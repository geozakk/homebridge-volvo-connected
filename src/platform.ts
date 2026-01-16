import type {
  API,
  Characteristic,
  DynamicPlatformPlugin,
  Logging,
  PlatformAccessory,
  PlatformConfig,
  Service,
} from "homebridge";

import { PLATFORM_NAME, PLUGIN_NAME } from "./settings.js";
import { VolvoConnectedPlatformAccessory } from "./platformAccessory.js";
import { VolvoClient } from "./volvo.js";

// This is only required when using Custom Services and Characteristics not support by HomeKit
import { EveHomeKitTypes } from "homebridge-lib/EveHomeKitTypes";

/**
 * Define the shape of your configuration to match config.schema.json
 */
export interface VolvoPlatformConfig extends PlatformConfig {
  vccApiKey?: string;
  clientId?: string;
  clientSecret?: string;
  vin?: string;
  refreshToken?: string;
}

/**
 * HomebridgePlatform
 * This class is the main constructor for your plugin, this is where you should
 * parse the user config and discover/register accessories with Homebridge.
 */
export class VolvoConnectedPlatform implements DynamicPlatformPlugin {
  public readonly Service: typeof Service;
  public readonly Characteristic: typeof Characteristic;

  // this is used to track restored cached accessories
  public readonly accessories: Map<string, PlatformAccessory> = new Map();
  public readonly discoveredCacheUUIDs: string[] = [];

  // This is only required when using Custom Services and Characteristics not support by HomeKit
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  public readonly CustomServices: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  public readonly CustomCharacteristics: any;

  // Your Volvo API Client
  public volvoClient?: VolvoClient;

  // Typed Config
  public readonly config: VolvoPlatformConfig;

  constructor(
    public readonly log: Logging,
    config: PlatformConfig,
    public readonly api: API
  ) {
    this.Service = api.hap.Service;
    this.Characteristic = api.hap.Characteristic;
    this.config = config as VolvoPlatformConfig;

    // This is only required when using Custom Services and Characteristics not support by HomeKit
    this.CustomServices = new EveHomeKitTypes(this.api).Services;
    this.CustomCharacteristics = new EveHomeKitTypes(this.api).Characteristics;

    this.log.debug("Finished initializing platform:", this.config.name);

    // Verify config is present
    if (
      !this.config.vccApiKey ||
      !this.config.clientId ||
      !this.config.clientSecret ||
      !this.config.refreshToken ||
      !this.config.vin
    ) {
      this.log.error(
        "Missing configuration. Please check your Homebridge settings."
      );
      return;
    }

    // Initialize the Volvo Client
    this.volvoClient = new VolvoClient(
      this.config.vccApiKey,
      this.config.clientId,
      this.config.clientSecret,
      this.config.refreshToken,
      this.log
    );

    // When this event is fired it means Homebridge has restored all cached accessories from disk.
    // Dynamic Platform plugins should only register new accessories after this event was fired,
    // in order to ensure they weren't added to homebridge already. This event can also be used
    // to start discovery of new accessories.
    this.api.on("didFinishLaunching", () => {
      log.debug("Executed didFinishLaunching callback");
      // run the method to discover / register your devices as accessories
      this.discoverDevices();
    });
  }

  /**
   * This function is invoked when homebridge restores cached accessories from disk at startup.
   * It should be used to set up event handlers for characteristics and update respective values.
   */
  configureAccessory(accessory: PlatformAccessory) {
    this.log.info("Loading accessory from cache:", accessory.displayName);

    // add the restored accessory to the accessories cache, so we can track if it has already been registered
    this.accessories.set(accessory.UUID, accessory);
  }

  /**
   * Registers the Volvo accessory.
   */
  discoverDevices() {
    if (!this.config.vin) {
      return;
    }

    const vin = this.config.vin;
    // Generate a unique id based on the VIN (constant)
    const uuid = this.api.hap.uuid.generate(vin);

    // See if an accessory with the same uuid has already been registered and restored from
    // the cached devices we stored in the `configureAccessory` method above
    const existingAccessory = this.accessories.get(uuid);

    if (existingAccessory) {
      // the accessory already exists
      this.log.info(
        "Restoring existing accessory from cache:",
        existingAccessory.displayName
      );

      // Create the accessory handler for the restored accessory
      new VolvoConnectedPlatformAccessory(this, existingAccessory);
    } else {
      // the accessory does not yet exist, so we need to create it
      this.log.info("Adding new accessory:", "Volvo XC90");

      // create a new accessory
      const accessory = new this.api.platformAccessory("Volvo XC90", uuid);

      // store the VIN in the `accessory.context`
      accessory.context.device = { vin: vin };

      // create the accessory handler for the newly create accessory
      new VolvoConnectedPlatformAccessory(this, accessory);

      // link the accessory to your platform
      this.api.registerPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [
        accessory,
      ]);
    }

    // push into discoveredCacheUUIDs
    this.discoveredCacheUUIDs.push(uuid);

    // Remove accessories that are no longer present (e.g. if you changed the VIN in config)
    for (const [uuid, accessory] of this.accessories) {
      if (!this.discoveredCacheUUIDs.includes(uuid)) {
        this.log.info(
          "Removing existing accessory from cache:",
          accessory.displayName
        );
        this.api.unregisterPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [
          accessory,
        ]);
      }
    }
  }
}
