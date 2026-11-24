// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Reader, type AsnResponse, type CountryResponse, type Response } from 'mmdb-lib';
import type { IpLocation } from '@shared/trace';
import { classifyAddress } from './publicAddress';

/** The country database's file, DB-IP "IP to Country Lite" (CC BY 4.0). */
export const COUNTRY_DATABASE_FILE = 'dbip-country-lite.mmdb';
/** The network-owner database's file, DB-IP "IP to ASN Lite" (CC BY 4.0). */
export const ASN_DATABASE_FILE = 'dbip-asn-lite.mmdb';

/**
 * Estimates where an IP address is (country only) and which network runs it, from the two DB-IP Lite databases
 * bundled with the app. Nothing is ever looked up online: the IPs a user's pages talk to never leave the computer.
 * The databases are opened on the first lookup, so an app that never traces never reads them.
 */
export class GeoLookup {
  private country: Reader<CountryResponse> | null = null;
  private asn: Reader<AsnResponse> | null = null;
  private openFailed = false;

  /**
   * @param folder Where the two `.mmdb` files are (`resources/geo` in dev, the app's resources when packaged).
   */
  public constructor(private readonly folder: string) {}

  /**
   * Where an address is estimated to be, and who runs it.
   * @param ip An IPv4 or IPv6 address.
   * @returns The estimate, or `null` for a non-public address (never looked up) or when the databases can't be read.
   */
  public lookup(ip: string): IpLocation | null {
    if (classifyAddress(ip) !== 'public' || !this.open()) {
      return null;
    }
    const country = safeGet(this.country, ip);
    const asn = safeGet(this.asn, ip);
    // A record's fields are typed as always there, but a lookup that finds nothing returns `null`.
    if (!country?.country && !asn) {
      return null;
    }
    return {
      countryCode: country?.country?.iso_code ?? null,
      countryName: country?.country?.names?.en ?? null,
      asn: asn ? asn.autonomous_system_number : null,
      org: asn ? asn.autonomous_system_organization : null,
    };
  }

  /**
   * The databases' edition from their build date, e.g. `November 2026`, for the page's attribution line.
   * @returns The edition, or `null` when the databases can't be read.
   */
  public edition(): string | null {
    if (!this.open() || !this.country) {
      return null;
    }
    const built = this.country.metadata.buildEpoch;
    return built.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  }

  /** Opens both databases once. A missing or broken file leaves lookups returning `null` rather than throwing. */
  private open(): boolean {
    if (this.country && this.asn) {
      return true;
    }
    if (this.openFailed) {
      return false;
    }
    try {
      this.country = new Reader<CountryResponse>(readFileSync(join(this.folder, COUNTRY_DATABASE_FILE)));
      this.asn = new Reader<AsnResponse>(readFileSync(join(this.folder, ASN_DATABASE_FILE)));
      return true;
    } catch (error) {
      console.error('Could not open the location databases:', error);
      this.openFailed = true;
      this.country = null;
      this.asn = null;
      return false;
    }
  }
}

/**
 * One record, or `null` if the reader rejects the address.
 * @param reader An open database.
 * @param ip The address.
 */
function safeGet<T extends Response>(reader: Reader<T> | null, ip: string): T | null {
  try {
    return reader?.get(ip) ?? null;
  } catch {
    return null;
  }
}
