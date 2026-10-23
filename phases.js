// ============================================================
//  PHASES — timeline data + slider UI
// ============================================================

export const PHASES = [
  {
    name: "INITIAL SURGE",
    short: "SURGE",
    end: 0.18,
    col: [255, 140, 100],
    dash: [1, 6],
  },
  {
    name: "SUSTAINED WAIT",
    short: "WAIT",
    end: 0.62,
    col: [140, 180, 160],
    dash: [10, 8],
  },
  {
    name: "PRE-RESULT",
    short: "PRE",
    end: 0.88,
    col: [240, 190, 100],
    dash: [18, 8, 4, 8],
  },
  {
    name: "RESOLUTION",
    short: "RESOLVE",
    end: 1.0,
    col: [150, 190, 255],
    dash: [],
  },
];

export function phaseIndexAt(p) {
  for (let i = 0; i < PHASES.length; i++) if (p < PHASES[i].end) return i;
  return PHASES.length - 1;
}

// Creates the phase slider as an HTML overlay. Returns handle object.
export function createPhaseSlider(onChange) {
  const container = document.createElement("div");
  Object.assign(container.style, {
    position: "fixed",
    bottom: "36px",
    left: "50%",
    transform: "translateX(-50%)",
    width: "min(60vw, 720px)",
    zIndex: 100,
    fontFamily: "sans-serif",
    userSelect: "none",
  });

  // Title
  const title = document.createElement("div");
  title.textContent = "PHASES OF THE LIMINAL PERIOD";
  Object.assign(title.style, {
    fontSize: "11px",
    fontWeight: "bold",
    letterSpacing: "1.2px",
    color: "rgba(200,205,220,0.75)",
    marginBottom: "6px",
  });
  container.appendChild(title);

  // Build gradient for track
  const stops = [];
  let prev = 0;
  for (const p of PHASES) {
    const c = `rgba(${p.col[0]},${p.col[1]},${p.col[2]},0.55)`;
    stops.push(`${c} ${prev * 100}%`);
    stops.push(`${c} ${p.end * 100}%`);
    prev = p.end;
  }

  const input = document.createElement("input");
  input.type = "range";
  input.min = 0;
  input.max = 1000;
  input.value = 0;
  Object.assign(input.style, {
    width: "100%",
    height: "12px",
    appearance: "none",
    WebkitAppearance: "none",
    borderRadius: "6px",
    background: `linear-gradient(to right, ${stops.join(",")})`,
    outline: "none",
    cursor: "pointer",
    display: "block",
  });
  container.appendChild(input);

  // Labels row
  const labelRow = document.createElement("div");
  Object.assign(labelRow.style, {
    display: "flex",
    marginTop: "5px",
    fontSize: "10px",
    fontWeight: "bold",
    letterSpacing: "0.5px",
  });
  prev = 0;
  for (const p of PHASES) {
    const lbl = document.createElement("span");
    lbl.textContent = p.short;
    lbl.style.flex = String(p.end - prev);
    lbl.style.textAlign = "center";
    lbl.style.color = `rgb(${p.col[0]},${p.col[1]},${p.col[2]})`;
    labelRow.appendChild(lbl);
    prev = p.end;
  }
  container.appendChild(labelRow);

  // Thumb styles
  const style = document.createElement("style");
  style.textContent = `
    #phase-slider input[type=range]::-webkit-slider-thumb {
      -webkit-appearance: none;
      width: 20px; height: 20px;
      border-radius: 50%;
      background: #f5f5fa;
      border: 3px solid #1a1c2e;
      box-shadow: 0 0 14px rgba(255,255,255,0.55);
      cursor: pointer;
    }
    #phase-slider input[type=range]::-moz-range-thumb {
      width: 20px; height: 20px;
      border-radius: 50%;
      background: #f5f5fa;
      border: 3px solid #1a1c2e;
      cursor: pointer;
    }
  `;
  document.head.appendChild(style);
  container.id = "phase-slider";

  input.addEventListener("input", () => {
    onChange(input.value / 1000);
  });

  document.body.appendChild(container);

  return {
    element: container,
    getProgress: () => input.value / 1000,
    setProgress: (p) => {
      input.value = Math.round(p * 1000);
    },
  };
}
