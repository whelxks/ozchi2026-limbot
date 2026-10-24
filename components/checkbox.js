// ============================================================
//  CHECKBOX — small reusable HTML overlay checkbox
// ============================================================
//
//  const box = createCheckbox({
//    label: "DEMO FILL",
//    title: "tooltip text",
//    checked: false,                 // initial state (onChange isn't called for it)
//    onChange: (checked) => { ... },
//  });
//  box.getChecked();  box.setChecked(true);  box.element
//
// Text uses the Tektur font that phases.js registers with @font-face
// (fonts are page-wide, so load order doesn't matter).

const FONT_FAMILY = `"Tektur", sans-serif`;

// By default the box sits just to the right of the phase timeline, bottom-aligned
// with it. phases.js is `min(60vw, 720px)` wide and centred, so:
const DEFAULT_POSITION = {
  bottom: "36px",
  left: "calc(50% + min(60vw, 720px) / 2 + 14px)",
};

export function createCheckbox({
  label = "",
  title = "",
  checked = false,
  onChange = () => {},
  accent = "#F64690", // checkbox tick colour
  position = DEFAULT_POSITION, // any CSS position props, e.g. { top, right }
} = {}) {
  const container = document.createElement("label");
  container.title = title;
  Object.assign(container.style, {
    position: "fixed",
    zIndex: 100,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "8px",
    boxSizing: "border-box",
    fontFamily: FONT_FAMILY,
    fontSize: "10px",
    fontWeight: "bold",
    letterSpacing: "0.8px",
    color: "rgba(200,205,220,0.75)",
    cursor: "pointer",
    userSelect: "none",
    // same dark panel look as the phase timeline
    background: "rgba(12, 14, 24, 0.85)",
    padding: "12px 14px",
    borderRadius: "14px",
    backdropFilter: "blur(6px)",
    ...position,
  });

  const text = document.createElement("span");
  text.textContent = label;

  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = checked;
  Object.assign(input.style, {
    width: "18px",
    height: "18px",
    margin: "0",
    cursor: "pointer",
    accentColor: accent,
  });

  container.appendChild(text);
  container.appendChild(input);
  document.body.appendChild(container);

  input.addEventListener("change", () => onChange(input.checked));

  return {
    element: container,
    getChecked: () => input.checked,
    setChecked: (on) => {
      input.checked = !!on;
    },
  };
}