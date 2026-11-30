const BASE32 = "0123456789bcdefghjkmnpqrstuvwxyz";

export function encodeGeohash(
  latitude: number,
  longitude: number,
  precision = 9,
): string {
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180 ||
    !Number.isInteger(precision) ||
    precision < 1 ||
    precision > 12
  ) {
    throw new RangeError("Coordinates or geohash precision are invalid.");
  }

  let latRange: [number, number] = [-90, 90];
  let lngRange: [number, number] = [-180, 180];
  let result = "";
  let bit = 0;
  let character = 0;
  let useLongitude = true;

  while (result.length < precision) {
    const range = useLongitude ? lngRange : latRange;
    const value = useLongitude ? longitude : latitude;
    const midpoint = (range[0] + range[1]) / 2;
    if (value >= midpoint) {
      character = (character << 1) | 1;
      range[0] = midpoint;
    } else {
      character <<= 1;
      range[1] = midpoint;
    }

    useLongitude = !useLongitude;
    bit += 1;
    if (bit === 5) {
      result += BASE32[character];
      bit = 0;
      character = 0;
    }
  }
  return result;
}

export function decodeGeohashCenter(geohash: string): {
  latitude: number;
  longitude: number;
} {
  if (!geohash || [...geohash].some((character) => !BASE32.includes(character))) {
    throw new RangeError("Geohash is invalid.");
  }

  let latRange: [number, number] = [-90, 90];
  let lngRange: [number, number] = [-180, 180];
  let useLongitude = true;

  for (const character of geohash) {
    const value = BASE32.indexOf(character);
    for (let mask = 16; mask > 0; mask >>= 1) {
      const range = useLongitude ? lngRange : latRange;
      const midpoint = (range[0] + range[1]) / 2;
      if ((value & mask) !== 0) range[0] = midpoint;
      else range[1] = midpoint;
      useLongitude = !useLongitude;
    }
  }

  return {
    latitude: (latRange[0] + latRange[1]) / 2,
    longitude: (lngRange[0] + lngRange[1]) / 2,
  };
}

export function neighboringGeohashes(
  latitude: number,
  longitude: number,
  precision = 7,
): string[] {
  encodeGeohash(latitude, longitude, precision);
  let longitudeBits = 0;
  let latitudeBits = 0;
  for (let bit = 0; bit < precision * 5; bit += 1) {
    if (bit % 2 === 0) longitudeBits += 1;
    else latitudeBits += 1;
  }
  const latitudeStep = 180 / 2 ** latitudeBits;
  const longitudeStep = 360 / 2 ** longitudeBits;
  const cells = new Set<string>();

  for (let row = -1; row <= 1; row += 1) {
    for (let column = -1; column <= 1; column += 1) {
      const neighborLatitude = Math.max(
        -90,
        Math.min(90 - Number.EPSILON, latitude + row * latitudeStep),
      );
      const neighborLongitude =
        ((((longitude + column * longitudeStep + 180) % 360) + 360) % 360) -
        180;
      cells.add(encodeGeohash(neighborLatitude, neighborLongitude, precision));
    }
  }
  return [...cells];
}

export function distanceInMeters(
  first: { latitude: number; longitude: number },
  second: { latitude: number; longitude: number },
): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = radians(second.latitude - first.latitude);
  const longitudeDelta = radians(second.longitude - first.longitude);
  const firstLatitude = radians(first.latitude);
  const secondLatitude = radians(second.latitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(firstLatitude) *
      Math.cos(secondLatitude) *
      Math.sin(longitudeDelta / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}
