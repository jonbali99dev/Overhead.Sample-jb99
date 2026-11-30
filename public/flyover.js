import { displayFontFor } from "./config.js";
import {
  aircraftModelCode,
  flightLabelLayout,
  fliesRight,
  planeShape,
  planeSizeFor,
} from "./flight.js";
import {
  canStartLiveFlight,
  liveAnimationTime,
  metresFromFeet,
} from "./tracking.js";

const names = {
    QFA: "Qantas",
    VOZ: "Virgin Australia",
    JST: "Jetstar",
    RXA: "Rex",
    UAE: "Emirates",
    SIA: "Singapore Airlines",
    ANZ: "Air New Zealand",
    QTR: "Qatar Airways",
    CPA: "Cathay Pacific",
    ETD: "Etihad",
    THA: "Thai Airways",
    ANA: "ANA",
    JAL: "Japan Airlines",
    UAL: "United Airlines",
    DAL: "Delta Air Lines",
    CSN: "China Southern",
    CES: "China Eastern",
    CCA: "Air China",
    SCO: "Scoot",
    QLK: "QantasLink",
  },
  models = {
    B738: "Boeing 737-800",
    B789: "Boeing 787-9",
    B788: "Boeing 787-8",
    B77W: "Boeing 777-300ER",
    A388: "Airbus A380",
    A320: "Airbus A320",
    A321: "Airbus A321",
    A359: "Airbus A350-900",
    DH8D: "Dash 8",
    SF34: "Saab 340",
    B744: "Boeing 747-400",
    E190: "Embraer E190",
  };
const airlineCodes = {
  QFA: "QF",
  VOZ: "VA",
  JST: "JQ",
  RXA: "ZL",
  UAE: "EK",
  SIA: "SQ",
  ANZ: "NZ",
  QTR: "QR",
  CPA: "CX",
  ETD: "EY",
  THA: "TG",
  ANA: "NH",
  JAL: "JL",
  UAL: "UA",
  DAL: "DL",
  CSN: "CZ",
  CES: "MU",
  CCA: "CA",
  SCO: "TR",
  QLK: "QF",
};

export function createFlyover(stage, { onMissingRoute = () => {} } = {}) {
  const layer = stage.querySelector("#flyover");
  const attribution = stage.querySelector("#attribution");
  let config,
    activeAnimation,
    activeFlight,
    frozen = false;
  function updateShadow(shadow, aircraftType) {
    const shape = planeShape(config.thickness, aircraftType);
    shadow.parentElement.style.setProperty(
      "--plane-size",
      planeSizeFor(config, aircraftType) / 100,
    );
    const layout = flightLabelLayout(
      config,
      aircraftType,
      !shadow.classList.contains("reverse"),
    );
    shadow.parentElement.style.setProperty(
      "--flight-label-left",
      `${layout.left}%`,
    );
    shadow.parentElement.style.setProperty(
      "--flight-label-scale",
      layout.scale,
    );
    shadow.style.opacity = config.opacity / 100;
    shadow
      .querySelector("feGaussianBlur")
      .setAttribute("stdDeviation", config.blur);
    const contour = shadow.querySelector("[data-aircraft]");
    contour.setAttribute("d", shape.outline);
    contour.setAttribute("stroke-width", shape.strokeWidth);
    shadow.setAttribute(
      "aria-label",
      `${aircraftModelCode(aircraftType) || "Generic"} aircraft shadow`,
    );
  }

  const shadowMarkup = `<svg class="plane-shadow" viewBox="0 0 1000 680" preserveAspectRatio="xMidYMid meet" aria-label="Aircraft shadow" role="img">
 <defs><filter id="soft-shadow" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB"><feGaussianBlur/></filter></defs>
 <path data-aircraft stroke="#141812" stroke-linejoin="round"/>
</svg>`;
  function stopFlight() {
    activeAnimation?.cancel();
    activeAnimation = null;
    activeFlight = null;
    frozen = false;
    layer.hidden = true;
    attribution.hidden = true;
  }
  function fly(a, route, demo = false, freeze = false) {
    stopFlight();
    layer.replaceChildren();
    layer.hidden = false;
    const group = document.createElement("div");
    group.className = "flying-group";
    group.innerHTML = shadowMarkup;
    const shadow = group.querySelector("svg");
    const right = fliesRight(a, route, config);
    shadow.classList.toggle("reverse", !right);
    updateShadow(shadow, a.t);
    const label = document.createElement("div");
    label.className = "flight-label";
    group.append(label);
    layer.append(group);
    activeFlight = { a, route, demo, label };
    updateFlightLabel();
    if (!demo && !route) onMissingRoute(a);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const travel = Math.max(90, 35 + planeSizeFor(config, a.t) / 2);
    activeAnimation = group.animate(
      reduce
        ? [{ transform: "translateX(0)" }, { transform: "translateX(0)" }]
        : [
            { transform: `translateX(${right ? -travel : travel}%)` },
            { transform: `translateX(${right ? travel : -travel}%)` },
          ],
      { duration: config.duration * 1000, easing: "linear", fill: "forwards" },
    );
    if (!demo)
      activeAnimation.currentTime = liveAnimationTime(
        a.triggerSeconds,
        config.duration,
      );
    const animation = activeAnimation;
    animation.finished
      .then(() => {
        if (activeAnimation === animation) stopFlight();
      })
      .catch(() => {});
    if (freeze) {
      animation.pause();
      animation.currentTime = config.duration * 500;
      frozen = true;
    }
  }
  function updateFlightLabel() {
    const { a, route, demo, label } = activeFlight;
    const reportedCallsign = a.flight?.trim();
    const callsign =
      reportedCallsign && !/^@+$/.test(reportedCallsign)
        ? reportedCallsign
        : a.r || "Aircraft";
    const prefix = callsign.slice(0, 3).toUpperCase();
    const airline = route?.airline || names[prefix];
    const code = route?.airlineCode || airlineCodes[prefix];
    const company = document.createElement("p");
    company.className = "flight-company";
    if (airline) {
      const badge = document.createElement("span");
      badge.className = "airline-badge";
      badge.setAttribute("aria-hidden", "true");
      badge.textContent =
        code ||
        airline
          .split(/\s+/)
          .slice(0, 2)
          .map((word) => word[0])
          .join("");
      if (/^[A-Z0-9]{2}$/.test(code || "")) {
        const logo = document.createElement("img");
        logo.alt = "";
        logo.referrerPolicy = "no-referrer";
        logo.hidden = true;
        logo.addEventListener("load", () => {
          logo.hidden = false;
          badge.replaceChildren(logo);
        }, { once: true });
        logo.addEventListener("error", () => logo.remove(), { once: true });
        logo.src = `https://images.kiwi.com/airlines/64/${code}.png`;
        badge.append(logo);
      }
      company.append(badge, airline);
    } else {
      company.textContent = "Aircraft overhead";
    }
    const heading = document.createElement("h2");
    const { origin, destination } = route ?? {};
    heading.textContent = origin && destination
      ? `${origin} → ${destination}`
      : origin ? `From ${origin}` : destination ? `To ${destination}` : callsign;
    const details = document.createElement("div");
    details.className = "flight-details";
    label.replaceChildren(company, heading, details);
    const rows = [
      ["flight-model", models[a.t] || a.t],
      [
        "flight-metric",
        Number.isFinite(a.alt_baro)
          ? `Altitude ${Math.round(metresFromFeet(a.alt_baro)).toLocaleString("en-AU")} m`
          : null,
      ],
      [
        "flight-metric",
        Number.isFinite(a.closestDistance)
          ? `Distance ${Math.round(a.closestDistance * 1000).toLocaleString("en-AU")} m ${a.closestDirection || ""}`.trim()
          : null,
      ],
      [
        "flight-demo",
        demo
          ? "Simulated flight"
          : route
            ? "Estimated route"
            : "Route unavailable",
      ],
    ];
    for (const [className, text] of rows) {
      if (!text) continue;
      const row = document.createElement("p");
      row.className = className;
      row.textContent = text;
      details.append(row);
    }
    attribution.textContent =
      config.flightProvider === "flyitalyadsb"
        ? "FlyItalyADSB · flyitalyadsb.com · CC BY-SA 4.0"
        : route?.source === "adsbdb"
          ? "adsb.lol · ODbL · adsbdb.com"
          : "adsb.lol · ODbL";
    attribution.hidden = demo;
  }

  function setSettings(settings) {
    config = settings;
    stage.style.fontFamily = displayFontFor(settings);
    if (frozen) {
      const { a, route } = activeFlight;
      fly(a, route, true, true);
    } else if (activeFlight) {
      updateShadow(layer.querySelector(".plane-shadow"), activeFlight.a.t);
    }
  }
  function demo(arriving, model, freeze = false) {
    const aircraft = {
      hex: "demo",
      flight: arriving ? "QFA412" : "VOZ859",
      t: model || "B738",
      lat: config.lat,
      lon: config.lon,
      track: arriving ? 160 : 340,
      alt_baro: 2400,
      closestDistance: 0.45,
      closestDirection: arriving ? "north" : "south",
    };
    const route = arriving
      ? {
          origin: "Melbourne",
          destination: "Sydney",
          originCode: "MEL",
          destinationCode: "SYD",
        }
      : {
          origin: "Sydney",
          destination: "Melbourne",
          originCode: "SYD",
          destinationCode: "MEL",
        };
    fly(aircraft, route, true, freeze);
  }
  return {
    setSettings,
    demo,
    fly,
    stop: stopFlight,
    get frozen() {
      return frozen;
    },
    canStart() {
      return canStartLiveFlight(
        activeFlight,
        activeAnimation?.currentTime || 0,
        activeAnimation?.effect.getTiming().duration / 1000 || config.duration,
      );
    },
    setRoute(aircraft, route) {
      if (
        activeFlight &&
        !activeFlight.demo &&
        activeFlight.a.hex === aircraft.hex &&
        activeFlight.a.flight?.trim() === aircraft.flight?.trim()
      ) {
        activeFlight.route = route;
        updateFlightLabel();
      }
    },
  };
}
