export const cities: Record<string, number[]> = {
  Bengaluru: [12.9716, 77.5946],
  Mumbai: [19.076, 72.8777],
  Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867],
  Chennai: [13.0827, 80.2707],
  Pune: [18.5204, 73.8567],
};

export function locateCity(lat: number, lng: number) {
  // Approximate distance in km for matching a device to a nearby city centre.
  return Object.keys(cities).find((name) => {
    const [a, b] = cities[name];
    return (
      Math.hypot(lat - a, (lng - b) * Math.cos((a * Math.PI) / 180)) * 111 <= 40
    );
  });
}
