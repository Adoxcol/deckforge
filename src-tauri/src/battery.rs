//! Read-only battery queries for LAMZU Maya X and the original Corsair HS80.
//! Protocol references: https://github.com/HeyOkay/HaloBattery/blob/main/docs/protocols.md
//! Only vendor control collections are opened; no configuration commands are sent.
use serde::{Deserialize, Serialize};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatteryReading {
    pub percent: Option<u8>,
    pub charging: bool,
}
impl BatteryReading {
    pub fn label(&self) -> String {
        match (self.percent, self.charging) {
            (Some(p), true) => format!("{p}% charging"),
            (Some(p), false) => format!("{p}%"),
            (None, true) => "Charging".into(),
            (None, false) => "Unavailable".into(),
        }
    }
}
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct PeripheralBatteries {
    pub mouse: BatteryReading,
    pub headset: BatteryReading,
}
#[derive(Default)]
struct Cache {
    value: PeripheralBatteries,
    sampled: Option<Instant>,
    polling: bool,
}
static CACHE: OnceLock<Mutex<Cache>> = OnceLock::new();

/// Called by live sampling. HID I/O never blocks the live/input worker.
pub fn snapshot() -> PeripheralBatteries {
    let cache = CACHE.get_or_init(|| Mutex::new(Cache::default()));
    let mut guard = cache.lock().unwrap_or_else(|e| e.into_inner());
    if !guard.polling && guard.sampled.map_or(true, |t| t.elapsed() >= Duration::from_secs(30)) {
        guard.polling = true;
        if std::thread::Builder::new().name("peripheral-battery".into()).spawn(|| {
            let value = poll();
            let mut guard = CACHE.get().unwrap().lock().unwrap_or_else(|e| e.into_inner());
            guard.value = value;
            guard.sampled = Some(Instant::now());
            guard.polling = false;
        }).is_err() { guard.polling = false; }
    }
    if guard.sampled.is_some_and(|t| t.elapsed() < Duration::from_secs(65)) {
        guard.value.clone()
    } else { PeripheralBatteries::default() }
}

fn parse_mouse(bytes: &[u8]) -> Option<BatteryReading> {
    if bytes.len() < 8 || bytes[..6] != [0xa1, 0, 2, 2, 0, 0x83] || bytes[6] > 1 || bytes[7] > 100 {
        return None;
    }
    Some(BatteryReading { percent: Some(bytes[7]), charging: bytes[6] == 1 })
}
fn parse_headset(bytes: &[u8], target: u8) -> Option<BatteryReading> {
    if bytes.len() < 6 || bytes[..4] != [1, target.checked_sub(8)?, 2, 0] { return None; }
    let raw = u16::from_le_bytes([bytes[4], bytes[5]]);
    (raw <= 1000).then(|| BatteryReading { percent: Some(((raw + 5) / 10).min(100) as u8), charging: false })
}
fn mouse(device: &hidapi::HidDevice) -> Option<BatteryReading> {
    // Windows includes the zero report ID before the 64-byte payload.
    let mut query = [0u8; 65];
    query[1..7].copy_from_slice(&[0, 0, 2, 2, 0, 0x83]);
    device.send_feature_report(&query).ok()?;
    for _ in 0..4 {
        std::thread::sleep(Duration::from_millis(100));
        let mut reply = [0u8; 65];
        let len = device.get_feature_report(&mut reply).ok()?;
        if len > 1 {
            if let Some(reading) = parse_mouse(&reply[1..len]) { return Some(reading); }
        }
    }
    None
}
fn headset(device: &hidapi::HidDevice, target: u8) -> Option<BatteryReading> {
    let mut query = [0u8; 64];
    query[..4].copy_from_slice(&[2, target, 2, 0x0f]);
    if device.write(&query).ok()? != query.len() { return None; }
    let deadline = Instant::now() + Duration::from_millis(600);
    while Instant::now() < deadline {
        let mut reply = [0u8; 64];
        let len = device.read_timeout(&mut reply, 100).ok()?;
        if let Some(reading) = parse_headset(&reply[..len], target) { return Some(reading); }
    }
    None
}
fn poll() -> PeripheralBatteries {
    let mut out = PeripheralBatteries::default();
    let Ok(api) = hidapi::HidApi::new() else { return out; };
    let charging_cable = api.device_list().any(|d| d.vendor_id() == 0x1b1c && d.product_id() == 0x0a6a);
    for info in api.device_list() {
        if info.vendor_id() == 0x373e && matches!(info.product_id(), 0x001c | 0x001e)
            && info.usage_page() == 0xffff && info.usage() == 0 && info.interface_number() == 2 {
            if let Ok(device) = info.open_device(&api) {
                if let Some(reading) = mouse(&device) {
                    if out.mouse.percent.is_none() || reading.charging { out.mouse = reading; }
                }
            }
        }
        if info.vendor_id() == 0x1b1c && matches!(info.product_id(), 0x0a69 | 0x0a6b)
            && info.usage_page() == 0xff42 && info.interface_number() == 3 {
            if let Ok(device) = info.open_device(&api) {
                let target = if info.product_id() == 0x0a69 { 8 } else { 9 };
                if let Some(reading) = headset(&device, target) { out.headset = reading; }
            }
        }
    }
    out.headset.charging = charging_cable;
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn validates_battery_replies() {
        assert_eq!(parse_mouse(&[0xa1,0,2,2,0,0x83,1,73]).unwrap().label(), "73% charging");
        assert!(parse_mouse(&[0xa1,0,2,2,0,0x83,0,101]).is_none());
        assert!(parse_mouse(&[0xa1,0,2,2,0,0x83,2,50]).is_none());
        assert!(parse_mouse(&[0; 64]).is_none());
        assert!(parse_mouse(&[0xa1]).is_none());
        assert_eq!(parse_headset(&[1,1,2,0,0xe5,2],9).unwrap().percent, Some(74));
        assert!(parse_headset(&[1,0,2,0,0xe5,2],9).is_none());
        assert!(parse_headset(&[1,1,2,0,0xff,0xff],9).is_none());
        assert!(parse_headset(&[1,1,2,1,50,0],9).is_none());
        assert_eq!(BatteryReading::default().label(), "Unavailable");
        assert_eq!(BatteryReading { percent: None, charging: true }.label(), "Charging");
        assert_eq!(parse_mouse(&[0xa1,0,2,2,0,0x83,0,0]).unwrap().label(), "0%");
    }
    #[test]
    #[ignore = "queries connected physical devices"]
    fn connected_battery_probe() {
        let api = hidapi::HidApi::new().unwrap();
        for d in api.device_list().filter(|d| d.vendor_id() == 0x373e) {
            println!("LAMZU {:04x} interface {} usage {:04x}:{:04x}", d.product_id(), d.interface_number(), d.usage_page(), d.usage());
        }
        let result = poll();
        println!("{}", serde_json::to_string_pretty(&result).unwrap());
        assert!(result.mouse.percent.is_some(), "LAMZU must answer the battery query");
    }
}
