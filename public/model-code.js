export function aircraftModelCode(type) {
 const code=typeof type==='string'?type.trim().toUpperCase():'';
 return /^[A-Z0-9]{2,4}$/.test(code)?code:'';
}
