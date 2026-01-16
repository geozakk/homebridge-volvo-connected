import axios from "axios";
import { Logger } from "homebridge";

export class VolvoClient {
  private accessToken: string = "";
  private tokenExpiry: number = 0; // Timestamp when token expires

  constructor(
    private apiKey: string,
    private clientId: string,
    private clientSecret: string,
    private refreshToken: string,
    private log: Logger
  ) {}

  /**
   * Returns a valid access token. Refreshes if necessary.
   */
  private async getAccessToken(): Promise<string> {
    // Check if current token is valid (with 2-minute buffer)
    if (this.accessToken && Date.now() < this.tokenExpiry - 120000) {
      return this.accessToken;
    }

    this.log.debug("Refreshing Volvo Access Token...");

    try {
      const response = await axios.post(
        "https://volvoid.eu.volvocars.com/as/token.oauth2",
        new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: this.refreshToken,
          client_id: this.clientId,
          client_secret: this.clientSecret,
        }),
        { headers: { "Content-Type": "application/x-www-form-urlencoded" } }
      );

      this.accessToken = response.data.access_token;
      // Update expiry: Current time + expires_in (seconds) * 1000
      this.tokenExpiry = Date.now() + response.data.expires_in * 1000;

      // OPTIONAL: If the API returns a new refresh token, you might want to update it in memory,
      // though typically the original refresh token lasts a long time.
      if (response.data.refresh_token) {
        this.refreshToken = response.data.refresh_token;
      }

      return this.accessToken;
    } catch (error) {
      this.log.error("Failed to refresh token. Check your credentials.");
      throw error;
    }
  }

  /**
   * Generic GET request to Volvo Connected Vehicle API
   */
  async get(vin: string, endpoint: string) {
    const token = await this.getAccessToken();
    const url = `https://api.volvocars.com/connected-vehicle/v2/vehicles/${vin}/${endpoint}`;

    const response = await axios.get(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        "vcc-api-key": this.apiKey,
        Accept: "application/vnd.volvocars.api.connected-vehicle.vehicle+json",
      },
    });
    return response.data.data;
  }

  /**
   * Lock the car
   */
  async lockCar(vin: string) {
    const token = await this.getAccessToken();
    const url = `https://api.volvocars.com/connected-vehicle/v2/vehicles/${vin}/commands/lock`;

    await axios.post(
      url,
      {},
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "vcc-api-key": this.apiKey,
          "Content-Type":
            "application/vnd.volvocars.api.connected-vehicle.lockstatus.v1+json",
        },
      }
    );
  }

  /**
   * Unlock the car
   */
  async unlockCar(vin: string) {
    const token = await this.getAccessToken();
    const url = `https://api.volvocars.com/connected-vehicle/v2/vehicles/${vin}/commands/unlock`;

    await axios.post(
      url,
      {},
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "vcc-api-key": this.apiKey,
          "Content-Type":
            "application/vnd.volvocars.api.connected-vehicle.lockstatus.v1+json",
        },
      }
    );
  }
}
