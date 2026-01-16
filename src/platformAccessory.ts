import { Service, PlatformAccessory, CharacteristicValue } from "homebridge";

import { VolvoConnectedPlatform } from "./platform.js";

/**
 * VolvoConnectedPlatformAccessory
 * An instance of this class is created for each accessory your platform registers.
 */
export class VolvoConnectedPlatformAccessory {
  private service: Service;

  constructor(
    private readonly platform: VolvoConnectedPlatform,
    private readonly accessory: PlatformAccessory
  ) {
    // 1. Set accessory information
    this.accessory
      .getService(this.platform.Service.AccessoryInformation)!
      .setCharacteristic(this.platform.Characteristic.Manufacturer, "Volvo")
      .setCharacteristic(this.platform.Characteristic.Model, "XC90")
      .setCharacteristic(
        this.platform.Characteristic.SerialNumber,
        accessory.context.device.vin
      );

    // 2. Get the LockMechanism service (or add it if it doesn't exist)
    this.service =
      this.accessory.getService(this.platform.Service.LockMechanism) ||
      this.accessory.addService(this.platform.Service.LockMechanism);

    // Set the service name (this shows up in the Home app)
    this.service.setCharacteristic(
      this.platform.Characteristic.Name,
      "Volvo Lock"
    );

    // 3. Register handlers for the Lock Characteristics

    // Handle "SET" requests (User clicks lock/unlock in Home app)
    this.service
      .getCharacteristic(this.platform.Characteristic.LockTargetState)
      .onSet(this.setLockState.bind(this));

    // Handle "GET" requests (HomeKit asks "Is it locked?")
    this.service
      .getCharacteristic(this.platform.Characteristic.LockCurrentState)
      .onGet(this.getLockState.bind(this));

    // 4. Start a polling loop to keep status updated in the background
    // Volvo API rate limits are strict, so we poll every 2 minutes (120,000ms)
    setInterval(() => {
      this.getLockState();
    }, 120000);
  }

  /**
   * Handle "SET" requests from HomeKit
   * This is triggered when the user taps the Lock icon in the Home app.
   */
  async setLockState(value: CharacteristicValue) {
    const vin = this.accessory.context.device.vin;
    // value is 1 for SECURED (Lock), 0 for UNSECURED (Unlock)
    const isSecured =
      value === this.platform.Characteristic.LockTargetState.SECURED;

    try {
      if (isSecured) {
        this.platform.log.info("Requesting Car Lock...");
        await this.platform.volvoClient?.lockCar(vin);
      } else {
        this.platform.log.info("Requesting Car Unlock...");
        await this.platform.volvoClient?.unlockCar(vin);
      }

      // If the API call didn't throw an error, we assume it worked.
      // We update the "Current State" to match the "Target State" immediately so the spinner stops.
      this.service.updateCharacteristic(
        this.platform.Characteristic.LockCurrentState,
        value
      );
      this.platform.log.info(
        isSecured ? "Car Locked Successfully" : "Car Unlocked Successfully"
      );
    } catch (error) {
      this.platform.log.error("Failed to toggle lock state:", error);
      // Tell HomeKit the operation failed
      throw new this.platform.api.hap.HapStatusError(
        this.platform.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE
      );
    }
  }

  /**
   * Handle "GET" requests from HomeKit
   * This determines the current status of the lock.
   */
  async getLockState(): Promise<CharacteristicValue> {
    const vin = this.accessory.context.device.vin;

    try {
      // 1. Fetch latest data from Volvo
      // We ask for the 'doors' endpoint
      const data = await this.platform.volvoClient?.get(vin, "doors");

      // 2. Parse the result
      // API usually returns { carLocked: "LOCKED" | "UNLOCKED" | "PARTIALLY_LOCKED" }
      const isLocked = data.carLocked === "LOCKED";

      // 3. Convert to HomeKit format
      const currentHash = isLocked
        ? this.platform.Characteristic.LockCurrentState.SECURED
        : this.platform.Characteristic.LockCurrentState.UNSECURED;

      const targetHash = isLocked
        ? this.platform.Characteristic.LockTargetState.SECURED
        : this.platform.Characteristic.LockTargetState.UNSECURED;

      this.platform.log.debug(`Volvo Door Status: ${data.carLocked}`);

      // 4. Update the characteristics
      this.service.updateCharacteristic(
        this.platform.Characteristic.LockTargetState,
        targetHash
      );
      this.service.updateCharacteristic(
        this.platform.Characteristic.LockCurrentState,
        currentHash
      );

      return currentHash;
    } catch (error) {
      this.platform.log.error("Failed to fetch lock state:", error);
      // If we can't reach Volvo, show "No Response" in HomeKit
      throw new this.platform.api.hap.HapStatusError(
        this.platform.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE
      );
    }
  }
}
