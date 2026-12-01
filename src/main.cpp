#include <Arduino.h>
#include "config.h"
#include "motor_control.h"
#include "ros_comm.h"
#include "wifi_manager.h"

void setup() {
    Serial.begin(115200);
    configInit();
    wifiInit();
    motorInit();
    stopAll();
    rosInit();
}

void loop() {
    motorUpdate();
    rosSpin();
}
