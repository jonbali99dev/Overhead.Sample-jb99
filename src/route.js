import { normalizeRoute, normalizeStandingRoute } from "../lib/routes.js";

export async function routeResponse(
  params,
  fetchUpstream = fetch,
  { apiKey, useStandingRoutes = false } = {},
) {
  const callsign = String(params.get("callsign") || "")
    .trim()
    .toUpperCase();
  const latitude = params.get("lat");
  const longitude = params.get("lon");
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (
    !/^[A-Z0-9]{3,10}$/.test(callsign) ||
    !latitude?.trim() ||
    !longitude?.trim() ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    Math.abs(lat) > 85 ||
    Math.abs(lon) > 180
  ) {
    return Response.json(
      { error: "Valid callsign and coordinates required" },
      { status: 400 },
    );
  }

  let route = null;
  try {
    const response = await fetchUpstream(
      `https://api.adsb.lol/api/0/route/${callsign}/${lat.toFixed(3)}/${lon.toFixed(3)}`,
      {
        signal: AbortSignal.timeout(3500),
        redirect: "manual",
        headers: apiKey ? { "x-api-key": apiKey } : {},
      },
    );
    if (response.ok) route = normalizeRoute(await response.json());
  } catch {
    // Try the standing route database when the live route lookup fails.
  }

  if (!route && useStandingRoutes) {
    try {
      const response = await fetchUpstream(
        `https://api.adsbdb.com/v0/callsign/${callsign}`,
        {
          signal: AbortSignal.timeout(5000),
          redirect: "manual",
        },
      );
      if (response.ok)
        route = normalizeStandingRoute(await response.json(), callsign, {
          lat,
          lon,
        });
    } catch {
      // The flyover can still display the aircraft's callsign and details.
    }
  }
  return Response.json(
    { route },
    {
      headers: {
        "Cache-Control": `public, s-maxage=${route ? 300 : 20}, max-age=0`,
      },
    },
  );
}
