# Micro-ROS ESP32-S3 Mecanum Car Controller

ESP32-S3 firmware integrating closed-loop PID mecanum wheel motor control, runtime NVS-backed configuration, non-blocking Wi-Fi STA management, and ROS 2 (micro-ROS Jazzy over Serial or Wi-Fi UDP) communication.

---

## Architecture

```text
Micro_ROS_ESP32S3/
├── platformio.ini          # PlatformIO config (esp32-s3-devkitc-1, ROS 2 Jazzy, custom dual transport)
├── include/                # ESP32-S3 Firmware C++ Headers
│   ├── config.h            # RobotConfig struct & runtime config / NVS API
│   ├── wifi_manager.h      # Non-blocking Wi-Fi STA connection & status API
│   ├── motor_control.h     # Motor struct, state externs & kinematics/PID API
│   └── ros_comm.h          # micro-ROS lifecycle, dual transport & spin API
├── src/                    # ESP32-S3 Firmware C++ Sources (PlatformIO)
│   ├── main.cpp            # Entry point: initializes modules and runs motorUpdate() + rosSpin()
│   ├── config.cpp          # Defaults, clamping, quote-aware JSON/KV parser, NVS flash persistence
│   ├── wifi_manager.cpp    # Non-blocking Wi-Fi STA connect/reconnect & JSON status formatter
│   ├── motor_control.cpp   # Encoder ISRs, PID loop, mecanum kinematics, displacement tasks
│   └── ros_comm.cpp        # Custom Serial/Wi-Fi UDP transports, reconnect state machine, pubs/subs
└── web/                    # Browser-based Web Simulator & Telemetry Console (React + Vite)
    ├── index.html          # Web simulator entry HTML
    └── src/
        ├── App.tsx         # Console layout & real-time simulation loop
        ├── components/     # 2D Arena, Drive Pad, PID Chart, ROS 2 Topic & Config panels
        └── sim/            # TypeScript simulation ports of config, motorControl & rosComm
```

### Runtime Flow

```text
setup()
  ├─ Serial.begin(115200)
  ├─ configInit()     ──► Load defaults + overrides from ESP32 NVS ("car_cfg")
  ├─ wifiInit()       ──► Non-blocking Wi-Fi STA init (auto-connects if ssid is set)
  ├─ motorInit()      ──► Configure H-bridge/PWM pins + attach 4 encoder ISRs
  ├─ stopAll()
  └─ rosInit()        ──► Select Serial or Wi-Fi UDP transport & init message buffers

loop()
  ├─ motorUpdate()    ──► Every pid_ms (default 20 ms): update displacement task & 4-wheel PID
  └─ rosSpin()        ──► Update Wi-Fi state + run micro-ROS agent state machine:
                          WAITING_AGENT -> AGENT_AVAILABLE -> AGENT_CONNECTED -> AGENT_DISCONNECTED
                          (Auto-stops motors via stopAll() if Wi-Fi or micro-ROS agent disconnects)
```

> **Note:** When Serial transport is active, `Serial` (115200 baud) carries XRCE-DDS binary packets, so raw `Serial.print` debugging is omitted.
>
> **Anti-Lockout Recovery (if Wi-Fi or Agent IP/port is misconfigured):**
> - **Automatic Serial Fallback & Cold-Boot Wi-Fi Probing:** While waiting for a micro-ROS agent in `wifi` mode, the firmware probes USB Serial (`115200` baud) every 4th cycle (~2 s) until Wi-Fi connects, then immediately resets the probe cycle and prioritizes Wi-Fi UDP (7 consecutive UDP probes with 400 ms × 3 attempts to accommodate first-packet ARP resolution, followed by 1 Serial fallback probe every 8th cycle). Simply plug in USB and run `ros2 run micro_ros_agent micro_ros_agent serial --dev /dev/ttyACM0 -b 115200` to connect over Serial, inspect `/wifi_status` (`active_transport: "serial"`), fix `ssid`/`password`/`agent_ip` via `/wifi_set`, and send `"wifi"` on `/wifi_set` once connected (automatically persisted to NVS).
> - **Hardware `BOOT` Button Reset:** Holding the `BOOT` button (`GPIO 0`) for 3 seconds resets all parameters to defaults (`serial` mode), saves to NVS, and disconnects Wi-Fi.
> - **Plain-Text Serial Recovery:** When disconnected, sending `serial\n` or `reset\n` over USB Serial switches back to Serial mode (saved to NVS) or resets NVS defaults.

---

## Hardware Pinout (ESP32-S3)

| Wheel | `IN1` | `IN2` | `PWM` | `ENC_A` (RISING ISR) | `ENC_B` | Inverted (`inv`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Front-Left (`mFL`) | 4 | 5 | 6 | 7 | 15 | `false` |
| Front-Right (`mFR`) | 16 | 17 | 18 | 8 | 9 | `true` |
| Rear-Left (`mRL`) | 10 | 11 | 12 | 13 | 14 | `true` |
| Rear-Right (`mRR`) | 21 | 47 | 48 | 1 | 2 | `true` |

---

## ROS 2 Interface

- **Node name:** `esp32s3_car_node`
- **ROS 2 Distro:** `jazzy`
- **Transports:** `serial` (115200 baud, default) or `wifi` (UDP, runtime switchable)

### Subscribed Topics (Control, Config & Wi-Fi)

| Topic | Type | Description |
| :--- | :--- | :--- |
| `/cmd_vel` | `geometry_msgs/msg/Twist` | Standard ROS velocity control (`linear.x` forward m/s, `linear.y` left m/s, `angular.z` CCW rad/s). All zeros calls `stopAll()`. |
| `/wheel_cmd` | `std_msgs/msg/Float32MultiArray` | Direct 4-wheel target RPMs: `[FL, FR, RL, RR]` (requires at least 4 floats). |
| `/motor_cmd` | `std_msgs/msg/String` | Text commands via `parseCmd()`: single keys (`W`, `X`, `A`, `D`, `Q`, `E`, `Z`, `C`, `S`, `R`, `0`), CSV RPMs (`"60,60,60,60"`), or relative displacement JSON (`'{"x":0.5,"y":0.0,"vel":0.3}'`). |
| `/config_set` | `std_msgs/msg/String` | Update any config parameter (including Wi-Fi & transport) via JSON or `key=value`, or send `"save"`, `"load"`, `"reset"`, `"get"`. |
| `/wifi_set` | `std_msgs/msg/String` | Dedicated Wi-Fi & transport control: accepts JSON or `key=value` (`ssid`, `password`, `agent_ip`, `agent_port`, `transport`, `save`), or commands `"connect"`, `"disconnect"`, `"status"`, `"get"`, `"wifi"`, `"serial"`. Transport switches via `"wifi"`/`"serial"` or `transport`/`use_wifi` auto-save to NVS (unless `"save":false` is specified). |

### Published Topics (Telemetry, Config & Wi-Fi)

| Topic | Type | Rate | Payload |
| :--- | :--- | :--- | :--- |
| `/motor_info` | `std_msgs/msg/Float32MultiArray` | 20 Hz (`info_ms`) | 12 floats: `[FL_rpm, FR_rpm, RL_rpm, RR_rpm, FL_tgt, FR_tgt, RL_tgt, RR_tgt, FL_dist_m, FR_dist_m, RL_dist_m, RR_dist_m]` |
| `/motor_status` | `std_msgs/msg/String` | 4 Hz (`status_ms`) | `"FL:<cur>/<tgt> FR:<cur>/<tgt> RL:<cur>/<tgt> RR:<cur>/<tgt> Task:<0\|1>"` |
| `/config_info` | `std_msgs/msg/String` | On connect, change, `"get"`, and every `cfg_ms` (default 2000 ms) | JSON object of all `RobotConfig` parameters (password masked as `"has_pwd":true/false`) |
| `/wifi_status` | `std_msgs/msg/String` | On connect, Wi-Fi state change, `/wifi_set`, and every `wifi_ms` (default 1000 ms) | JSON: `{"status":"CONNECTED","code":3,"ssid":"...","ip":"...","rssi":-52,"mac":"...","transport":"wifi","active_transport":"serial","agent_ip":"...","agent_port":8888,"ros_connected":true}` |

---

## Runtime Configuration Parameters (`RobotConfig`)

All parameters can be read on `/config_info` and modified live via `/config_set` (Wi-Fi fields also via `/wifi_set`). Changes take effect immediately and can be saved to ESP32 NVS flash (`"car_cfg"` namespace).

| Key | Alias | Default | Valid Range | Description |
| :--- | :--- | :---: | :---: | :--- |
| `ppr` | `pulses_per_rev` | `616.0` | `1 .. 100000` | Encoder pulses per wheel revolution |
| `deadzone` | `pwm_deadzone` | `15` | `0 .. 255` | PWM deadzone offset |
| `pid_ms` | `pid_interval_ms` | `20` | `1 .. 1000` | PID & displacement update period (ms) |
| `max_rpm` | `max_rpm` | `135.0` | `1 .. 1000` | Maximum allowed wheel RPM |
| `key_rpm` | `key_rpm` | `80.0` | `1 .. 1000` | Default RPM for single-key / displacement commands |
| `wheel_d` | `wheel_diameter` | `0.080` | `0.01 .. 1.0` | Wheel diameter in meters (recomputes `wheelCircum`) |
| `lat_scale` | `lateral_scale` | `1.05` | `0.1 .. 5.0` | Lateral odometry/displacement slip compensation |
| `radius` | `robot_radius` | `0.18` | `0.01 .. 2.0` | Effective turning radius $L_x + L_y$ (m) for `angular.z` |
| `lat_sign` | `lateral_sign` | `-1` | `-1` / `1` | Lateral kinematics sign (`-1`: Top-O / Ground-X `FL=/ FR=\ RL=\ RR=/`; `1`: Top-X / Ground-O `FL=\ FR=/ RL=/ RR=\`) |
| `yaw_sign` | `turn_sign` | `1` | `-1` / `1` | Angular rotation torque direction (`1`: standard `S`=CCW / `R`=CW; `-1`: inverted) |
| `yaw_kp` | `heading_kp` | `0.0` | `0.0 .. 20.0` | Closed-loop encoder heading-hold gain during translation & displacement moves (`0` = off; enable e.g. `1.5` after verifying all 4 encoders) |
| `top_view` | — | `"o_top"` | `"o_top"` / `"x_top"` | Top-view wheel layout display (`"o_top"` vs `"x_top"`), decoupled from `lat_sign` and `yaw_sign` |
| `mecanum` | `wheel_layout` | `"o_top"` | `"o_top"` / `"x_top"` | Standalone preset alias (`"o_top"`/`"x_ground"` sets `top_view=o_top, lat_sign=-1`; `"x_top"`/`"o_ground"` sets `top_view=x_top, lat_sign=1`; leaves `yaw_sign` independent) |
| `inv_fl`..`inv_rr` | `fl_inv`..`rr_inv` | `0,1,1,1` | `0` / `1` | Per-wheel motor + encoder polarity inversion (runtime tunable, saved to NVS) |
| `enc_fl`..`enc_rr` | `fl_enc_inv`..`rr_enc_inv` | `0,0,0,0` | `0` / `1` | Per-wheel encoder-only direction flip relative to motor drive |
| `kp` / `ki` / `kd` | — | `1.2` / `1.8` / `0.05` | `0 .. 100` | PID gains |
| `alpha` | `rpm_filter_alpha` | `0.25` | `0.01 .. 1.0` | Low-pass filter coefficient on raw RPM |
| `i_lim` | `integral_limit` | `130.0` | `0 .. 1000` | PID integral anti-windup clamp |
| `info_ms` | `info_pub_ms` | `50` | `10 .. 10000` | `/motor_info` publish interval (ms) |
| `status_ms` | `status_pub_ms` | `250` | `20 .. 10000` | `/motor_status` publish interval (ms) |
| `cfg_ms` | `config_pub_ms` | `2000` | `0 .. 60000` | `/config_info` periodic publish interval (ms; `0` = on-demand only) |
| `wifi_ms` | `wifi_pub_ms` | `1000` | `0 .. 60000` | `/wifi_status` periodic publish interval (ms; `0` = on-demand/state-change only) |
| `ssid` | `wifi_ssid` | `""` | up to 32 chars | Wi-Fi SSID |
| `password` | `pwd`, `psk`, `wifi_password` | `""` | up to 64 chars | Wi-Fi password (empty for open networks) |
| `agent_ip` | — | `"192.168.1.100"` | IPv4 string | micro-ROS UDP agent IP address |
| `agent_port` | — | `8888` | `1 .. 65535` | micro-ROS UDP agent port |
| `transport` | `use_wifi` | `"serial"` | `"serial"` / `"wifi"` | Active micro-ROS transport (`use_wifi` accepts `true`/`false`) |

---

## Build & Upload

Compile firmware with PlatformIO (clean environment):

```bash
cd ~/Documents/PlatformIO/Projects/Micro_ROS_ESP32S3 && \
env -i \
  HOME="$HOME" \
  USER="$USER" \
  PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:$HOME/.platformio/penv/bin" \
  ~/.platformio/penv/bin/pio run
```

Upload to ESP32-S3:

```bash
~/.platformio/penv/bin/pio run --target upload
```

---

## Quick Usage (ROS 2 CLI)

### 1. Start the micro-ROS Agent

- **Serial mode (default on fresh flash):**
  ```bash
  ros2 run micro_ros_agent micro_ros_agent serial --dev /dev/ttyACM0 -b 115200
  ```
- **Wi-Fi UDP mode:**
  ```bash
  ros2 run micro_ros_agent micro_ros_agent udp4 --port 8888
  ```

### 2. Configure Wi-Fi & Switch Transport

```bash
# Monitor Wi-Fi connection status
ros2 topic echo /wifi_status

# Set Wi-Fi SSID & password (connects in background while staying on Serial)
ros2 topic pub --once /wifi_set std_msgs/msg/String \
  '{data: "{\"ssid\":\"MyWiFi\",\"password\":\"MyPassword\",\"save\":true}"}'

# Set agent IP/port, switch transport to Wi-Fi UDP, and save to NVS
# (Note: sending "wifi"/"serial" or changing transport on /wifi_set also auto-saves transport to NVS)
ros2 topic pub --once /wifi_set std_msgs/msg/String \
  '{data: "{\"agent_ip\":\"192.168.1.50\",\"agent_port\":8888,\"transport\":\"wifi\",\"save\":true}"}'

# Or trigger immediate status / connect / disconnect
ros2 topic pub --once /wifi_set std_msgs/msg/String "{data: 'status'}"
ros2 topic pub --once /wifi_set std_msgs/msg/String "{data: 'connect'}"
```

### 3. Control Motors & Read Telemetry

```bash
# Velocity control (Twist)
ros2 topic pub --once /cmd_vel geometry_msgs/msg/Twist \
  "{linear: {x: 0.25, y: 0.0, z: 0.0}, angular: {x: 0.0, y: 0.0, z: 0.0}}"

# Stop
ros2 topic pub --once /cmd_vel geometry_msgs/msg/Twist "{}"

# Direct 4-wheel RPMs [FL, FR, RL, RR]
ros2 topic pub --once /wheel_cmd std_msgs/msg/Float32MultiArray "{data: [60.0, 60.0, 60.0, 60.0]}"

# Relative displacement move (x, y in meters, vel in m/s or RPM)
ros2 topic pub --once /motor_cmd std_msgs/msg/String '{data: "{\"x\":0.0,\"y\":0.5,\"vel\":0.3}"}'

# Read motor telemetry & config
ros2 topic echo /motor_info
ros2 topic echo /motor_status
ros2 topic echo /config_info
```
