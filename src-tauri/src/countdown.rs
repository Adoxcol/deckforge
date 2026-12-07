//! Named timers keep running while pages change. Only configuration is persisted.
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, sync::{Mutex, OnceLock}, time::Instant};

#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    pub id: String,
    pub seconds: u32,
    #[serde(default)] pub break_seconds: u32,
}
pub fn parse(raw: &str) -> Result<Config, String> {
    let config: Config = serde_json::from_str(raw).map_err(|_| "Choose a timer name and duration")?;
    if config.id.trim().is_empty() || config.id.len() > 80 || !(1..=86400).contains(&config.seconds)
        || config.break_seconds > 86400 {
        return Err("Timer needs a name and a duration between 1 second and 24 hours".into());
    }
    Ok(config)
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Face { pub label: String, pub running: bool, pub remaining: u32, pub phase: String }
struct Timer { config: Config, remaining: u32, remaining_time: std::time::Duration, deadline: Option<Instant>, on_break: bool, done: bool }
impl Timer {
    fn new(config: Config) -> Self { Self { remaining: config.seconds, remaining_time: std::time::Duration::from_secs(config.seconds.into()), config, deadline: None, on_break: false, done: false } }
    fn tick(&mut self, now: Instant) {
        if let Some(deadline) = self.deadline {
            let left = deadline.saturating_duration_since(now);
            self.remaining_time = left;
            self.remaining = left.as_secs().saturating_add(u64::from(left.subsec_nanos() > 0)) as u32;
            if self.remaining == 0 { self.deadline = None; self.done = true; }
        }
    }
    fn toggle(&mut self, now: Instant) {
        self.tick(now);
        if self.deadline.take().is_some() { return; }
        if self.done {
            self.on_break = self.config.break_seconds > 0 && !self.on_break;
            self.remaining = if self.on_break { self.config.break_seconds } else { self.config.seconds };
            self.remaining_time = std::time::Duration::from_secs(self.remaining.into());
            self.done = false;
        }
        self.deadline = Some(now + self.remaining_time);
    }
    fn face(&mut self, now: Instant) -> Face {
        self.tick(now);
        let phase = if self.done { "Done" } else if self.on_break { "Break" } else if self.config.break_seconds > 0 { "Focus" } else { "Timer" };
        let time = format!("{:02}:{:02}", self.remaining / 60, self.remaining % 60);
        Face { label: if self.done { "Done!".into() } else { format!("{phase} {time}") }, running: self.deadline.is_some(), remaining: self.remaining, phase: phase.into() }
    }
}
fn timers() -> &'static Mutex<BTreeMap<String, Timer>> {
    static TIMERS: OnceLock<Mutex<BTreeMap<String, Timer>>> = OnceLock::new();
    TIMERS.get_or_init(|| Mutex::new(BTreeMap::new()))
}
pub fn execute(action: &str, raw: &str) -> Result<String, String> {
    let config = parse(raw)?;
    let mut timers = timers().lock().unwrap_or_else(|e| e.into_inner());
    if timers.len() >= 128 && !timers.contains_key(&config.id) { return Err("At most 128 named timers can be used per session".into()); }
    let timer = timers.entry(config.id.clone()).or_insert_with(|| Timer::new(config.clone()));
    if timer.config != config || action == "timer.reset" { *timer = Timer::new(config); }
    if action != "timer.reset" { timer.toggle(Instant::now()); }
    Ok(timer.face(Instant::now()).label)
}
pub fn snapshot() -> BTreeMap<String, Face> {
    let now = Instant::now();
    timers().lock().unwrap_or_else(|e| e.into_inner()).iter_mut().map(|(id, timer)| (id.clone(), timer.face(now))).collect()
}
pub fn label(raw: &str, faces: &BTreeMap<String, Face>) -> String {
    match parse(raw) {
        Ok(config) => faces.get(&config.id).map(|f| f.label.clone()).unwrap_or_else(|| format!("{:02}:{:02}", config.seconds / 60, config.seconds % 60)),
        Err(_) => "Set timer".into(),
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn pause_resume_completion_and_break_are_deterministic() {
        let now = Instant::now();
        let mut t = Timer::new(Config { id: "focus".into(), seconds: 10, break_seconds: 3 });
        t.toggle(now);
        t.toggle(now + std::time::Duration::from_secs(4));
        assert_eq!(t.face(now + std::time::Duration::from_secs(20)).remaining, 6);
        t.toggle(now + std::time::Duration::from_secs(20));
        assert_eq!(t.face(now + std::time::Duration::from_secs(26)).phase, "Done");
        t.toggle(now + std::time::Duration::from_secs(30));
        assert_eq!(t.face(now + std::time::Duration::from_secs(30)).phase, "Break");
        t.face(now + std::time::Duration::from_secs(40));
        t.toggle(now + std::time::Duration::from_secs(41));
        assert_eq!(t.remaining, 10);
        assert!(!t.on_break);
    }
    #[test]
    fn rejects_unbounded_or_missing_config() {
        for raw in ["{}", r#"{"id":"","seconds":60}"#, r#"{"id":"x","seconds":86401}"#] { assert!(parse(raw).is_err()); }
    }
    #[test]
    fn repeated_pauses_preserve_fractional_seconds() {
        let now = Instant::now();
        let mut t = Timer::new(Config { id: "short".into(), seconds: 1, break_seconds: 0 });
        t.toggle(now);
        t.toggle(now + std::time::Duration::from_millis(400));
        t.toggle(now + std::time::Duration::from_secs(2));
        assert_eq!(t.face(now + std::time::Duration::from_millis(2600)).phase, "Done");
    }
}
