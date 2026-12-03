// Opens an address in the phone's own maps app:
// iPhone, iPad and Mac → Apple Maps; Android → whatever maps app is the default (geo: link); anything else → Google Maps.
const ua = navigator.userAgent || "";
export const isApple = /iPhone|iPad|iPod|Macintosh/.test(ua);
export const isAndroid = /Android/i.test(ua);

export function googleMaps(address, directions) {
  const a = encodeURIComponent(address);
  return directions ? `https://www.google.com/maps/dir/?api=1&destination=${a}` : `https://www.google.com/maps/search/?api=1&query=${a}`;
}
export function appleMaps(address, directions) {
  const a = encodeURIComponent(address);
  return directions ? `https://maps.apple.com/?daddr=${a}` : `https://maps.apple.com/?q=${a}`;
}
/** Opens the Apple Maps app itself (an https link can open Apple's web map inside an email app's browser). */
export function appleMapsApp(address, directions) {
  const a = encodeURIComponent(address);
  return directions ? `maps://?daddr=${a}` : `maps://?q=${a}`;
}
/** The best link for this device. */
export function mapHref(address, directions) {
  if (isApple) return appleMapsApp(address, directions);
  if (isAndroid) return `geo:0,0?q=${encodeURIComponent(address)}`;
  return googleMaps(address, directions);
}
