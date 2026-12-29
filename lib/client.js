window.__ModuleLoader__.load({
	id: "dsh-persona-switcher",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/client/index.jsx
var index_exports = {};
__export(index_exports, {
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(index_exports);
var import_react4 = require("react");

// src/client/ui-controls.jsx
var import_react = require("react");
var import_jsx_runtime = require("react/jsx-runtime");
var classes = (...names) => names.filter(Boolean).join(" ");
var Button = (0, import_react.forwardRef)(function Button2({ variant = "ghost", size = "md", icon, className, children, ...rest }, ref) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
    "button",
    {
      ref,
      type: "button",
      className: classes("ps-btn", `ps-btn--${variant}`, `ps-btn--${size}`, className),
      ...rest,
      children: [
        icon != null && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "ps-btn__icon", children: icon }),
        children
      ]
    }
  );
});
function Switch({
  checked,
  onChange,
  label,
  disabled = false,
  title,
  className,
  autoFocus,
  describedBy
}) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
    "button",
    {
      type: "button",
      role: "switch",
      "aria-checked": checked,
      "aria-label": label,
      "aria-describedby": describedBy,
      title,
      disabled,
      autoFocus,
      className: classes("ps-switch", className),
      onClick: () => {
        onChange(!checked);
      },
      children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "ps-switch__thumb" })
    }
  );
}

// src/client/form-model.js
var createSnapshotStore = (initial) => {
  let value = initial;
  const listeners = /* @__PURE__ */ new Set();
  return {
    getSnapshot: () => value,
    set(next) {
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
};
function settingsTextField(field) {
  return {
    field,
    format: (value) => typeof value === "string" ? value : "",
    parse: (text) => {
      const trimmed = text.trim();
      return trimmed === "" ? { kind: "clear" } : { kind: "set", value: trimmed };
    }
  };
}
var SettingsFormModel = class {
  constructor(scope, specs) {
    this.scope = scope;
    this.specs = new Map(specs.map((spec) => [spec.field, spec]));
    this.staged = /* @__PURE__ */ new Map();
    this.listeners = /* @__PURE__ */ new Set();
    this.baseline = void 0;
    this.saving = false;
    this.failed = false;
    this.error = null;
    this.unsubscribe = scope.subscribe(() => {
      this.publish();
    });
  }
  bind(project) {
    const store = createSnapshotStore(project());
    this.listeners.add(() => {
      store.set(project());
    });
    return store;
  }
  shell() {
    return {
      writable: this.scope.getSnapshot().writable,
      saving: this.saving,
      failed: this.failed
    };
  }
  field(field) {
    const staged = this.staged.get(field);
    const spec = this.spec(field);
    if (staged === void 0) {
      return {
        text: spec.format(this.sectionValue(field)),
        overridden: this.stored(field),
        invalid: false
      };
    }
    const write = staged.clear ? { kind: "clear" } : spec.parse(staged.text);
    return { text: staged.text, overridden: write?.kind === "set", invalid: write === void 0 };
  }
  actions() {
    return {
      edit: (field, text) => {
        this.stage(field, { text, clear: false });
      },
      save: () => this.save(),
      discard: () => {
        if (this.staged.size === 0 && !this.failed) return;
        this.staged.clear();
        this.baseline = void 0;
        this.failed = false;
        this.error = null;
        this.publish();
      }
    };
  }
  /**
   * Write the staged plan and report what happened.
   *
   * Returns a promise of `{ ok, error }` so callers can tell a landed save from
   * a refused or failed one: resolve-on-refusal used to look like success and
   * closed the default-role list even when nothing reached the Host.
   */
  async save() {
    const plan = this.plan();
    if (this.saving) return { ok: false, error: null };
    if (!plan.length) return { ok: true, error: null };
    if (!this.scope.getSnapshot().writable) {
      this.failed = true;
      this.publish();
      return { ok: false, error: null };
    }
    if (plan.some((item) => item.op === void 0)) {
      this.failed = true;
      this.publish();
      return { ok: false, error: null };
    }
    this.saving = true;
    this.failed = false;
    this.error = null;
    this.publish();
    try {
      const ops = plan.map((item) => item.op);
      const landed = await this.scope.mutate(ops, this.baseline?.revision);
      if (!landed) {
        this.failed = true;
        return { ok: false, error: null };
      }
      this.staged.clear();
      this.baseline = void 0;
      return { ok: true, error: null };
    } catch (reason) {
      this.failed = true;
      this.error = String(reason?.message ?? reason);
      return { ok: false, error: this.error };
    } finally {
      this.saving = false;
      this.publish();
    }
  }
  dispose() {
    this.unsubscribe();
    this.listeners.clear();
  }
  plan() {
    const plan = [];
    for (const [field, staged] of this.staged) {
      const spec = this.spec(field);
      if (staged.clear) {
        if (this.stored(field)) plan.push({ field, op: { op: "unset", path: [field] } });
        continue;
      }
      if (staged.text === spec.format(this.sectionValue(field))) continue;
      const write = spec.parse(staged.text);
      if (write === void 0) plan.push({ field });
      else if (write.kind === "clear") plan.push({ field, op: { op: "unset", path: [field] } });
      else plan.push({ field, op: { op: "set", path: [field], value: write.value } });
    }
    return plan;
  }
  stage(field, edit) {
    this.baseline ?? (this.baseline = this.scope.getSnapshot());
    this.staged.set(field, edit);
    this.failed = false;
    this.error = null;
    this.publish();
  }
  spec(field) {
    const spec = this.specs.get(field);
    if (spec === void 0) throw new Error(`plugin card has no field ${field}`);
    return spec;
  }
  snapshotOf() {
    return this.scope.getSnapshot();
  }
  sectionValue(field) {
    return this.snapshotOf().value?.[field];
  }
  userLayer() {
    return this.snapshotOf().user;
  }
  stored(field) {
    const user = this.userLayer();
    return user !== void 0 && Object.hasOwn(user, field);
  }
  /** Notify the bound selector hook after plugin-owned state changed. */
  publish() {
    for (const listener of this.listeners) listener();
  }
};

// src/client/mascot.jsx
var import_react2 = require("react");

// src/client/shared.js
var API_BASE = "/persona-switcher";

// src/client/mascot.jsx
var DOCK_ID = "dsh-persona-switcher-mascot-dock";
var STYLE_ID = "persona-switcher-mascot-style";
var SHOWN_KEY = "dsh-persona-switcher:mascot-shown";
var POS_KEY = "dsh-persona-switcher:mascot-pos";
var SIZE_KEY = "dsh-persona-switcher:mascot-size";
var MOTION_KEY = "dsh-persona-switcher:mascot-motion";
var MOTION_VALUES = ["system", "always", "never"];
var SIZE_MIN = 0.5;
var SIZE_MAX = 2.5;
var SHOWN_EVENT = "persona-switcher:mascot-shown";
var CHANGED_EVENT = "persona-switcher:changed";
var SIZE_EVENT = "persona-switcher:mascot-size-changed";
var MOTION_EVENT = "persona-switcher:mascot-motion-changed";
var POS_EVENT = "persona-switcher:mascot-pos-reset";
var EDGE = 8;
var DEFAULT_WIDTH = 140;
var POLL_MS = 5e3;
var REVISION_POLL_MS = 250;
var SESSION_RETRY_MS = 8e3;
var REVISION_SLOW_MS = 1500;
var PROBE_MS = 250;
var PROBE_FOR_MS = 6e4;
var clamp = (v, lo, hi) => Math.min(Math.max(lo, hi), Math.max(lo, v));
var readShown = () => {
  try {
    return window.localStorage.getItem(SHOWN_KEY) !== "0";
  } catch {
    return true;
  }
};
var readPos = () => {
  try {
    const raw = window.localStorage.getItem(POS_KEY);
    if (raw === null || raw === "") return null;
    const parsed = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object") return null;
    if (!Number.isFinite(parsed.x) || !Number.isFinite(parsed.y)) return null;
    return { x: parsed.x, y: parsed.y };
  } catch {
    return null;
  }
};
var writePos = (pos) => {
  try {
    window.localStorage.setItem(POS_KEY, JSON.stringify({ x: pos.x, y: pos.y }));
  } catch {
  }
};
var clearPos = () => {
  try {
    window.localStorage.removeItem(POS_KEY);
  } catch {
  }
};
var clampSize = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return 1;
  return Math.round(clamp(number, SIZE_MIN, SIZE_MAX) * 100) / 100;
};
var readSize = () => {
  try {
    const raw = window.localStorage.getItem(SIZE_KEY);
    return raw === null || raw === "" ? 1 : clampSize(raw);
  } catch {
    return 1;
  }
};
var writeSize = (value) => {
  const size = clampSize(value);
  try {
    window.localStorage.setItem(SIZE_KEY, String(size));
  } catch {
  }
  return size;
};
var normalizeMotion = (value) => value === "always" || value === "never" ? value : "system";
var readMotion = () => {
  try {
    return normalizeMotion(window.localStorage.getItem(MOTION_KEY));
  } catch {
    return "system";
  }
};
var writeMotion = (value) => {
  const motion = normalizeMotion(value);
  try {
    window.localStorage.setItem(MOTION_KEY, motion);
  } catch {
  }
  return motion;
};
var broadcast = (name) => {
  try {
    window.dispatchEvent(new CustomEvent(name));
  } catch {
  }
};
var onBroadcast = (name, listener) => {
  if (typeof window === "undefined" || typeof window.addEventListener !== "function") return () => {
  };
  window.addEventListener(name, listener);
  return () => window.removeEventListener(name, listener);
};
var viewport = () => ({
  w: window.innerWidth || 1280,
  h: window.innerHeight || 800
});
var fitToViewport = (pos, box) => {
  const { w, h: h2 } = viewport();
  const size = box ?? { w: DEFAULT_WIDTH, h: DEFAULT_WIDTH * 1.3 };
  return {
    x: clamp(Math.round(pos.x), EDGE, Math.max(EDGE, w - size.w - EDGE)),
    y: clamp(Math.round(pos.y), EDGE, Math.max(EDGE, h2 - size.h - EDGE))
  };
};
var defaultPos = (box) => {
  const { w, h: h2 } = viewport();
  const size = box ?? { w: DEFAULT_WIDTH, h: DEFAULT_WIDTH * 1.3 };
  return fitToViewport({ x: w - size.w - 24, y: Math.round(h2 * 0.62) }, size);
};
var boxOf = (node) => {
  if (node === null) return null;
  if (typeof node.getBoundingClientRect === "function") {
    const rect = node.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return { w: rect.width, h: rect.height };
    return null;
  }
  if (node.offsetWidth > 0 && node.offsetHeight > 0) return { w: node.offsetWidth, h: node.offsetHeight };
  return null;
};
var boxSize = (nodeRef, width, size = 1) => boxOf(nodeRef.current) ?? estimatedBox(width, size);
var boxSizeOf = (node, width, size = 1) => boxOf(node) ?? estimatedBox(width, size);
var estimatedBox = (width, size) => ({ w: width * size, h: Math.round(width * size * 1.3) });
var positionFromStorage = (box) => {
  const stored = readPos();
  return stored === null ? defaultPos(box) : fitToViewport(stored, box);
};
var api = async (path, signal) => {
  try {
    const response = await fetch(`${API_BASE}${path}`, { signal });
    if (!response.ok) return { ok: false, value: null };
    return { ok: true, value: await response.json() };
  } catch {
    return { ok: false, value: null };
  }
};
var artOf = (roles, roleId) => {
  if (typeof roleId !== "string" || roleId === "") return null;
  const role = roles.find((item) => item?.id === roleId);
  const mascot = role?.mascot;
  if (mascot === null || mascot === void 0) return null;
  if (typeof mascot.image !== "string" || mascot.image === "") return null;
  const match = /^(\d+)x(\d+)$/.exec(String(mascot.box ?? ""));
  if (match === null) return null;
  const width = Number(match[1]);
  if (!Number.isFinite(width) || width <= 0) return null;
  const height = Number(match[2]);
  return {
    role: roleId,
    label: typeof role.name === "string" && role.name !== "" ? role.name : roleId,
    src: mascot.image,
    width,
    height
  };
};
var FLIP_TOTAL_MS = 1e3;
var FLIP_COMMIT_MARGIN_MS = 200;
var planFlip = (target, displayed, reduced) => {
  if (target === null) return { displayed: null, flip: null };
  if (displayed === null) return { displayed: target, flip: null };
  if (displayed.src === target.src) return { displayed: target, flip: null };
  if (reduced) return { displayed: target, flip: null };
  return { displayed, flip: { to: target } };
};
var reducedMotion = () => {
  const motion = readMotion();
  if (motion === "always") return false;
  if (motion === "never") return true;
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches === true;
};
var preloadArtwork = (src) => new Promise((resolve) => {
  if (typeof Image !== "function") {
    resolve(true);
    return;
  }
  const probe = new Image();
  probe.onload = () => resolve(true);
  probe.onerror = () => resolve(false);
  probe.src = src;
});
var followSnapshot = (snapshot, listener) => {
  if (snapshot === null || typeof snapshot !== "object") return { value: void 0, stop: null };
  let value;
  try {
    value = typeof snapshot.getSnapshot === "function" ? snapshot.getSnapshot() : void 0;
  } catch {
    value = void 0;
  }
  const current = { value };
  let stop = null;
  try {
    if (typeof snapshot.subscribe === "function") {
      const off = snapshot.subscribe(() => {
        try {
          current.value = typeof snapshot.getSnapshot === "function" ? snapshot.getSnapshot() : void 0;
        } catch {
          current.value = void 0;
        }
        listener();
      });
      if (typeof off === "function") stop = off;
    }
  } catch {
    stop = null;
  }
  return { value, current, stop };
};
var isSeatService = (service) => service !== null && typeof service === "object" && service.mounted !== null && typeof service.mounted === "object";
var seatIdOf = (value) => {
  if (typeof value !== "string") return void 0;
  const trimmed = value.trim();
  return trimmed === "" ? void 0 : trimmed;
};
var STYLE_TEXT = `
#${DOCK_ID} { display: contents; }
.ps-mascot {
  position: fixed;
  left: 0;
  top: 0;
  /* The size multiplier lives on the wrapper, so the artwork keeps its own
     aspect ratio and the drag can still measure the painted box. */
  transform: scale(var(--ps-scale, 1));
  transform-origin: top left;
  z-index: 995;                 /* below the wallpaper engine's rope (996) */
  box-sizing: border-box;
  cursor: grab;
  opacity: 0;
  pointer-events: none;         /* hidden \u21D2 never in the hit-test path */
  touch-action: none;           /* keep the pointer stream unbroken while dragging */
  user-select: none;
  -webkit-user-select: none;
  /* A hidden mascot must not cost a compositing layer or an image decode: the
     dock is display:contents, so the artwork box is still in layout. */
  visibility: hidden;
  transition: opacity 150ms cubic-bezier(0.16, 1, 0.3, 1);
}
.ps-mascot.is-shown {
  opacity: 1;
  pointer-events: auto;
  visibility: visible;
}
.ps-mascot.is-dragging {
  cursor: grabbing;
  transition: none;             /* follow the pointer 1:1 while the hand is down */
}
.ps-mascot__art {
  display: block;
  width: 100%;
  height: auto;
  pointer-events: none;         /* the box owns the drag, the image never eats it */
  transform-origin: center;
  /* Hover growth, matched to the wallpaper engine's rope art (.we-rope__art):
     the same 1.06 on the same 120ms/ease timing. The growth is on the IMAGE, so
     the box keeps the size it was dragged to \u2014 the drag maths never sees it, and
     the element stays exactly where the user put it. */
  transition: transform 120ms ease;
}
.ps-mascot:hover .ps-mascot__art {
  transform: scale(1.06);
}
/* \u2500\u2500 The flip: a card with a face on each side, turned on its vertical axis \u2500\u2500
   Only present while .is-flipping is on the box, i.e. for the ~1s a role is
   being replaced. The stage owns the perspective; the card owns the turn; the
   two faces are the OLD art (front) and the NEW art (back). Both faces hide
   their back side (backface-visibility), so as the card turns past 90deg the
   front vanishes and the pre-rotated back swings into view \u2014 the paper-flip.
   object-fit: contain lets a predecessor of a different aspect letterbox into
   the new box instead of stretching. The card stays flat throughout: no lift,
   no shadow, and (per the coexistence rule at the top of this file) no filter.
   Reduced motion never reaches here: planFlip settles the swap in place, so no
   card is rendered at all (the effect survives, the 1s turn does not). */
.ps-mascot__stage {
  position: relative;
  width: 100%;
  /* The height is set inline from the incoming art's box, so the card has real
     bounds to turn within instead of collapsing to zero. */
  perspective: 700px;             /* depth for the turn; larger = gentler */
  pointer-events: none;           /* the box keeps the drag through the turn */
}
.ps-mascot__card {
  position: relative;
  width: 100%;
  height: 100%;
  transform-style: preserve-3d;   /* the faces stay in the card's 3D space */
  transform-origin: center center; /* the vertical mid-line: the flip axis */
  animation: ps-flip 1000ms both;
}
.ps-mascot__face {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;            /* never stretch a differently-shaped face */
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
  pointer-events: none;           /* the faces never eat the drag */
}
.ps-mascot__face--front {
  transform: rotateY(0deg);
}
.ps-mascot__face--back {
  transform: rotateY(180deg);     /* pre-turned, so it faces out as the card lands */
}
/* The turn, and nothing else: the card rotates about its vertical mid-line from
   face-on to face-on, eased in-out so it moves fastest through the edge-on 90deg
   (where the axis reads as the image's own centre). The card stays flat on the
   table throughout \u2014 no lift, no shadow. */
@keyframes ps-flip {
  0% {
    transform: rotateY(0deg);
    animation-timing-function: cubic-bezier(0.65, 0, 0.35, 1);
  }
  100% {
    transform: rotateY(180deg);
  }
}
/* A user who asked for reduced motion gets the SAME hover growth, applied
   instantly instead of animated. An earlier version cancelled the transform
   here, which silently removed the effect for every such user \u2014 and "reduce"
   is not rare: Chromium infers it from Windows' own animation setting, so a
   machine with "show animations" off reported reduce and the mascot stopped
   responding to the pointer entirely. Growing a little is the feedback; the
   120ms of easing is the part that is optional. */
@media (prefers-reduced-motion: reduce) {
  .ps-mascot { transition: none; }
  .ps-mascot__art { transition: none; }
}
`;
var PersonaMascot = (props) => {
  const { ctx, t } = props;
  const [seat, setSeat] = (0, import_react2.useState)(void 0);
  const [session, setSession] = (0, import_react2.useState)(null);
  const [roles, setRoles] = (0, import_react2.useState)([]);
  const [size, setSize] = (0, import_react2.useState)(() => readSize());
  const [revision, setRevision] = (0, import_react2.useState)(null);
  const nodeRef = (0, import_react2.useRef)(null);
  const dragRef = (0, import_react2.useRef)(null);
  (0, import_react2.useEffect)(() => {
    let cancelled = false;
    let stop = null;
    let timer = null;
    const start = Date.now();
    const arm = () => {
      if (cancelled) return;
      const service = typeof ctx.get === "function" ? ctx.get("sidebarRight") : null;
      if (service === void 0 || service === null) {
        const delay = Date.now() - start < PROBE_FOR_MS ? PROBE_MS : POLL_MS;
        timer = window.setTimeout(arm, delay);
        return;
      }
      if (!isSeatService(service)) {
        setSeat(void 0);
        timer = window.setTimeout(arm, PROBE_MS);
        return;
      }
      const followed = followSnapshot(service.mounted, () => {
        if (cancelled) return;
        setSession(null);
        setSeat(seatIdOf(followed.current.value));
      });
      stop = followed.stop;
      setSeat(seatIdOf(followed.current.value));
    };
    arm();
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
      if (stop !== null) {
        try {
          stop();
        } catch {
        }
      }
    };
  }, [ctx]);
  (0, import_react2.useEffect)(() => {
    if (seat === void 0 || seat === null) {
      setSession(null);
      return void 0;
    }
    const controller = new AbortController();
    let cancelled = false;
    let timer = null;
    let reported;
    let first = true;
    let failing = false;
    const cadence = () => document.visibilityState === "hidden" ? REVISION_SLOW_MS : REVISION_POLL_MS;
    const load = async () => {
      const read = await api(`/session?session=${encodeURIComponent(String(seat))}`, controller.signal);
      if (cancelled || controller.signal.aborted) return;
      failing = !read.ok;
      if (!read.ok) return;
      const payload = read.value;
      const roleId = payload?.liveRoleId;
      const next = typeof roleId === "string" && roleId !== "" ? roleId : null;
      if (first || next !== reported) {
        first = false;
        reported = next;
        setSession(next);
      }
    };
    const arm = (delay) => {
      timer = window.setTimeout(async () => {
        timer = null;
        if (cancelled) return;
        await load();
        if (cancelled) return;
        arm(failing ? SESSION_RETRY_MS : cadence());
      }, delay);
    };
    void load();
    arm(cadence());
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
      controller.abort();
    };
  }, [seat, revision]);
  (0, import_react2.useEffect)(() => {
    let cancelled = false;
    let timer = null;
    let last = null;
    let inFlight = false;
    const cadence = () => document.visibilityState === "hidden" ? REVISION_SLOW_MS : REVISION_POLL_MS;
    const ask = async () => {
      inFlight = true;
      try {
        const read = await api("/revision", void 0);
        if (cancelled) return false;
        if (!read.ok) return false;
        const next = read.value === null ? null : Number(read.value.revision);
        if (!Number.isFinite(next)) return false;
        if (last !== null && next !== last) setRevision(next);
        last = next;
        return true;
      } finally {
        inFlight = false;
      }
    };
    const arm = (delay) => {
      timer = window.setTimeout(async () => {
        timer = null;
        if (cancelled) return;
        const ok = await ask();
        if (cancelled) return;
        if (timer === null) arm(ok ? cadence() : REVISION_SLOW_MS);
      }, delay);
    };
    arm(cadence());
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (inFlight) return;
      if (timer !== null) window.clearTimeout(timer);
      timer = null;
      arm(0);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
  (0, import_react2.useEffect)(() => {
    if (seat === void 0 || seat === null || session === null) return void 0;
    const controller = new AbortController();
    let timer = null;
    let cancelled = false;
    let inFlight = false;
    const load = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      let ok = false;
      try {
        const read = await api("/roles", controller.signal);
        if (cancelled || controller.signal.aborted) return;
        ok = read.ok;
        const payload = read.ok ? read.value : null;
        if (payload !== null && Array.isArray(payload.roles)) setRoles(payload.roles);
      } finally {
        inFlight = false;
      }
      if (cancelled) return;
      timer = window.setTimeout(() => void load(), ok ? POLL_MS : SESSION_RETRY_MS);
    };
    const onChanged = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
      void load();
    };
    void load();
    window.addEventListener(CHANGED_EVENT, onChanged);
    return () => {
      cancelled = true;
      window.removeEventListener(CHANGED_EVENT, onChanged);
      if (timer !== null) window.clearTimeout(timer);
      controller.abort();
    };
  }, [seat, session]);
  (0, import_react2.useEffect)(() => {
    const onStored = (event) => {
      if (event.key !== void 0 && event.key !== null && event.key !== SHOWN_KEY) return;
      props.onShown(readShown());
    };
    window.addEventListener("storage", onStored);
    window.addEventListener(SHOWN_EVENT, onStored);
    return () => {
      window.removeEventListener("storage", onStored);
      window.removeEventListener(SHOWN_EVENT, onStored);
    };
  }, [props]);
  const art = session === null ? null : artOf(roles, session);
  const [displayed, setDisplayed] = (0, import_react2.useState)(null);
  const [flip, setFlip] = (0, import_react2.useState)(null);
  const displayedRef = (0, import_react2.useRef)(null);
  const flipRef = (0, import_react2.useRef)(null);
  const flipGen = (0, import_react2.useRef)(0);
  const settle = (next) => {
    displayedRef.current = next;
    flipRef.current = null;
    setDisplayed(next);
    setFlip(null);
  };
  const commitFlip = () => {
    const current = flipRef.current;
    if (current === null) return;
    settle(current.to);
  };
  const targetKey = art === null ? null : art.src;
  const visible = art !== null;
  const painting = flip !== null ? flip.to : displayed !== null ? displayed : art;
  const width = visible ? painting.width : DEFAULT_WIDTH;
  (0, import_react2.useEffect)(() => {
    const gen = ++flipGen.current;
    const plan = planFlip(art, displayedRef.current, reducedMotion());
    if (plan.flip === null) {
      settle(plan.displayed);
      return void 0;
    }
    let cancelled = false;
    void preloadArtwork(plan.flip.to.src).then((ok) => {
      if (cancelled || flipGen.current !== gen) return;
      if (!ok) {
        settle(art);
        return;
      }
      displayedRef.current = plan.displayed;
      flipRef.current = plan.flip;
      setDisplayed(plan.displayed);
      setFlip(plan.flip);
    });
    return () => {
      cancelled = true;
    };
  }, [targetKey]);
  (0, import_react2.useEffect)(() => {
    if (flip === null) return void 0;
    const timer = window.setTimeout(() => commitFlip(), FLIP_TOTAL_MS + FLIP_COMMIT_MARGIN_MS);
    return () => window.clearTimeout(timer);
  }, [flip]);
  const dragged = (0, import_react2.useRef)(false);
  const [pos, setPos] = (0, import_react2.useState)(() => positionFromStorage(estimatedBox(width, readSize())));
  (0, import_react2.useEffect)(() => {
    const node = nodeRef.current;
    if (pos === null || node === null) return;
    node.style.left = `${pos.x}px`;
    node.style.top = `${pos.y}px`;
  }, [pos]);
  (0, import_react2.useEffect)(() => {
    if (dragged.current) return;
    setPos((current) => current === null ? current : fitToViewport(current, boxSize(nodeRef, width, size)));
  }, [width, size]);
  (0, import_react2.useEffect)(() => onBroadcast(SIZE_EVENT, () => setSize(readSize())), []);
  (0, import_react2.useEffect)(() => {
    const reset = () => {
      dragged.current = false;
      setPos(positionFromStorage(boxSize(nodeRef, width, size)));
    };
    const off = onBroadcast(POS_EVENT, reset);
    const onStored = (event) => {
      if (event.key !== null && event.key !== POS_KEY) return;
      reset();
    };
    window.addEventListener("storage", onStored);
    return () => {
      off();
      window.removeEventListener("storage", onStored);
    };
  }, [width, size]);
  (0, import_react2.useEffect)(() => {
    const onResize = () => {
      if (dragRef.current !== null) return;
      setPos((current) => current === null ? current : fitToViewport(current, boxSize(nodeRef, width, size)));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [width, size]);
  const onPointerDown = (event) => {
    const node = nodeRef.current;
    if (node === null || dragRef.current !== null) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (pos === null) return;
    try {
      node.setPointerCapture(event.pointerId);
    } catch {
    }
    dragRef.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      baseX: pos.x,
      baseY: pos.y,
      moved: false
    };
    node.classList.add("is-dragging");
    event.preventDefault();
  };
  const onPointerMove = (event) => {
    const drag = dragRef.current;
    const node = nodeRef.current;
    if (drag === null || node === null || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && dx * dx + dy * dy < 9) return;
    drag.moved = true;
    const next = fitToViewport({ x: drag.baseX + dx, y: drag.baseY + dy }, boxSizeOf(node, width, size));
    node.style.left = `${next.x}px`;
    node.style.top = `${next.y}px`;
  };
  const endDrag = (event, persist) => {
    const drag = dragRef.current;
    const node = nodeRef.current;
    if (drag === null || drag.id !== event.pointerId) return;
    dragRef.current = null;
    if (node === null) return;
    node.classList.remove("is-dragging");
    try {
      node.releasePointerCapture(event.pointerId);
    } catch {
    }
    const moved = drag.moved && persist;
    const target = moved ? { x: drag.baseX + (event.clientX - drag.startX), y: drag.baseY + (event.clientY - drag.startY) } : { x: drag.baseX, y: drag.baseY };
    const next = fitToViewport(target, boxSizeOf(node, width, size));
    node.style.left = `${next.x}px`;
    node.style.top = `${next.y}px`;
    setPos(next);
    if (persist) writePos(next);
    if (moved) dragged.current = true;
  };
  const onPointerUp = (event) => endDrag(event, true);
  const onPointerCancel = (event) => endDrag(event, false);
  const onFlipEnd = (event) => {
    if (event.target != null && event.currentTarget != null && event.target !== event.currentTarget) return;
    commitFlip();
  };
  const artNode = !visible ? null : flip !== null ? (0, import_react2.createElement)(
    "div",
    { className: "ps-mascot__stage", style: { height: `${flip.to.height}px` } },
    (0, import_react2.createElement)(
      "div",
      { className: "ps-mascot__card", onAnimationEnd: onFlipEnd },
      // Front face: the art already on screen. `object-fit: contain` lets a
      // predecessor of another ratio letterbox into the new box instead of
      // stretching. Both faces are inert so they never eat the drag.
      (0, import_react2.createElement)("img", {
        className: "ps-mascot__face ps-mascot__face--front",
        src: displayed.src,
        alt: "",
        draggable: false,
        decoding: "async"
      }),
      // Back face: the incoming art, pre-rotated so it faces the viewer as
      // the card lands.
      (0, import_react2.createElement)("img", {
        className: "ps-mascot__face ps-mascot__face--back",
        src: flip.to.src,
        alt: "",
        draggable: false,
        decoding: "async"
      })
    )
  ) : (0, import_react2.createElement)("img", {
    className: "ps-mascot__art",
    src: painting.src,
    alt: "",
    draggable: false,
    decoding: "async",
    onError: () => {
      setRoles((current) => current.filter((item) => item?.id !== painting.role));
    }
  });
  const className = !visible ? "ps-mascot" : flip !== null ? "ps-mascot is-shown is-flipping" : "ps-mascot is-shown";
  return (0, import_react2.createElement)(
    "div",
    {
      ref: nodeRef,
      className,
      style: { width: `${width}px`, "--ps-scale": String(size) },
      role: "img",
      "aria-label": visible ? `${t("mascotAria")}: ${art.label}` : t("mascotAria"),
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel
    },
    artNode
  );
};
var MascotGate = (props) => {
  const [shown, setShown] = (0, import_react2.useState)(() => readShown());
  const { onShown } = props;
  (0, import_react2.useEffect)(() => {
    onShown(shown);
  }, [shown, onShown]);
  (0, import_react2.useEffect)(() => {
    const reread = () => setShown(readShown());
    const off = onBroadcast(SHOWN_EVENT, reread);
    const onStored = (event) => {
      if (event.key !== null && event.key !== SHOWN_KEY) return;
      reread();
    };
    window.addEventListener("storage", onStored);
    return () => {
      off();
      window.removeEventListener("storage", onStored);
    };
  }, []);
  if (!shown) return null;
  return (0, import_react2.createElement)(PersonaMascot, { ...props, shown, onShown: setShown });
};
var noopOnShown = () => {
};
var installMascot = (ctx, t) => {
  const slots = ctx?.slots ?? (typeof ctx?.get === "function" ? ctx.get("slots") : void 0);
  if (typeof slots?.inject !== "function" || typeof slots?.register !== "function") return void 0;
  const MascotSlot = () => (0, import_react2.createElement)(
    import_react2.Fragment,
    null,
    (0, import_react2.createElement)("style", { key: "style", id: STYLE_ID }, STYLE_TEXT),
    (0, import_react2.createElement)(
      "div",
      { key: "dock", id: DOCK_ID },
      (0, import_react2.createElement)(MascotGate, { ctx, t, onShown: noopOnShown })
    )
  );
  return slots.inject(
    "shell.overlay",
    () => slots.register(
      {
        name: "shell.overlay",
        id: "persona-switcher-mascot",
        order: 100
      },
      MascotSlot
    )
  );
};

// src/client/star-avatar.js
var STAR_AVATAR = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAMAAACdt4HsAAABIFBMVEX////+//////r///P+//D+/+/+/+3+/vn//uz+/ev/+uv/8+X9/fr9/u37+vL4+Pb39O7x8fHy6+Tl5ubZ19Ww3uyvx9bCt760tLy1p7Sqpreap86eoMCZnL2alKeTk6yPlLmPi5iJkcSHiap8tuR4qd13m9lplcuBisOBiLV6iMJjicR7hL59gql1gLpfgb1we7l3eJJserZrdbRneLlmdLZmdbBncbRkcbJkbrFibLFjbqptbXxfcq9fbaxfa65ea6Veaq5cZ61daKJUcq1Hca1VaalZZqhQZqZXYqJaX35PX5xOW5lLWJdRV3hLT3JCW5M0WY08TYU6RHUtQ3oyPHE4N0ssOGwnOG8iNm8jMGUhKl8kKEQYJ1wWHUQJCRjC3bvsAAALmklEQVR42k1XCXeaTBsdtW2a1NQgGHBDIe47rijEDa0LooiACkL+/7/4njFp3++enBwV7n3WeWYGIUAAUSxBRAIREjGH20mZKuM/6m610dTNRrOuxkZarVZzw71lEEEFUIRmUCQcRP8QQCRLEncd+WZtpOlU0h3fd3bzzUq1XM/3T+PJaj5ZGf6eJslAkJTh7fB//HCApYgAaNO2uxGniqQ4vmfq6gpjPl9pF9/bDFfT6fvUvbEIRSKszJL/KYRRmCXCAZIUbsZgpihDzXP01WQ2x7hLzNWrp4nT8XTcO/kCSUReCJqjwOMvfoDmIiAn+5sBvDw0XG08/jT+T2OiezoojCcDzT9AusKRKEcGAp98iuMogiLk23AEr48Ma/X/9C8MN44mSpI0GYICCbwIxQY+g6A4MkwQAdkdzGYz4BtAn67mIDD7IsPvk9lkddpI0ng0GBi+HAAfXlji7kIE+OFAhHNHw9FsNtSMyWo128wwa7b5EhiNJmOANgUPKnzn5HMkiQIsd88jwwRwGPa8kezOhyt9jPnqeD7/M/uzm3wKAF2aSMPxRhpPhkleOvsMZI670VgBchGhqMOukuTnk5GqTFersbaazMXKO+jMxhDWfLIZjaXxFCexxreSpY1nE2QkcT7gPHIEIsit0UgmC5XhBnfReKWNJ/NSsjLtQjWmM7E7UlfiaFBqbFbTTrJUSbYgDZEw8XaSIY8cFUaJ06CQTCZLK7XFd1bvqtatiPBDKSmWKt1xoTDaaINRJ5nsaJtVhx9WWmPLpwnoJ4eBECiS2s8ayUKyMNpNkoWuONR2lUo3meT5ZAerlvjRxBiKUiVZmOmb0Wg4mQw3/h7yH90eCAghwG1GhcKA727UCt9rdd51pS02sAP8kOc7w+FwNDA2nX6/U2ltDPgqDieDk09BKTMWLK8wve3NBxMo1m7VG4zEYc+YSuN2stQoteedwQgYw46xa3Q6nUG/bewGWHGo+DKsP9Y4QCE4ZYbpo9lOHA1FsSeeJFEU28oAGm84HGC09udKq91udzqSIQ7vPlk3EgUFfYcIejuASo8mA1XtieKg15asfl/sbqaDgTjtDAZgudNS7H6p0Wi1Ou3dpidiAdVnSfqwUREpSNB1E8iNJg0GvU6nIZ1bnVZfAV5fgU+ARk2R93y5Vmu0pKkGZkBBdA8ktd1tECWI88lsPBQnarvTbrdaFcUGW1P8sS01Go0axjYu1LFCrT/VcFTDYffkw/wydMRJE9zow95qerdV42W5Ueo3MGr9Wq1ULpfKdZllD+ksX6rVFE2BuMSBMj1ziD03kSJO3t/fRbGrYlKtxPMC+2kMyPUyj1Hfbjn2sH0rl0q8pKvtfr/f1XOxcsrOx1BnLN7RUxs1zE9nZW5bLvPwLqCczabTSWHPRVFUZrP1El/Wd1igrRVj+SVfzCFJ6YmQ9Z64qZX6ZT5bl2VaSIO7GOlsNptKJQWZi/4O0XIqXef5nQHl7LfVdS63XCxyaKd0QaDXFZUSL7xlhUyKi7JviQxYTgHS2WQqxcls8Pfvh/g2la0nlRNkt9OXjFze/DCPyOr3MFpjBWKtZ4DDRSmByQiYnkqkMwzDxmX6BRAEH97eyud2o9WGnlwcL77ZRKcWVug0Nko2XZfBZIKLBlmWOWQSGBkQ4CjuheZkWY7H5Uy9bEkV8KEruc2+50EVOiDQbVc2yltKOKQTDJ2gHqICI8gMk2CYTJpm41Fa/rjjtj8Iwkkp4Z5s6c1313HRPYJ2q6Ts39KyzLHC3j5wFM0lOIGhwX2W4V4iceDa9g0kbHnvKjy0ZKvdcpzL5YLEXrfbbTVK03O2ztGHL0t0nGNpIQEKHN6DBPng+65r2/DodhOgTSANDd0xTRMNwP92q8Er56xMYU/BlH2TH2iOJjkWAoqjIEEzcmbvXL2TAC8khGy2DN3eUBwTPOiKXeDXeOUkMMAHsu+5nEAhMk5GIaQ4S4d/I4FGlHe9ensGLHCpbAlcaEink7FH7V77LiD4B+AfbO/yKng2GQ09PDzQ9G+SpqhIOLC96IvF9Wj6iQQYYVIg0GhIb/AMPMBLqJyWcYDyAcyk9IvLot8hQDD0EAwGHx6QfDwuc8fj0dy+YDcFHpZ2oyPAPEPdMWiV+eQ2zn0cEv7VNP3r8SgEMD/0DSMUekBvy2Y+Vj0ujweCugtUQKF2oFAE9cb3NZTi2I8PSvaOSxM2d73/gNnfAVgghF6bsVwsn6su90TEtukUXtitysGGbbY3rkAG+HTK/pCJw3G5PHpesVgHge9fAIUgmYzFXmOxWHUbQQeBwZOh0qlt/ROH3ldYIJvKfHzEI9vlMl/1zFgsFQQP/imABBW7I19HETmRSmMPpIrmOh6SdiBQSr/ZHzcKCctiLFbMxWJk8CuCv058I0ksUISo2RSUEQQ2lb0LfaAYJZyDbObwQSF2+Wko9vszfxjfnz9FnqJRimEZguJS6TdcBa1iOLqBFAcSCoMoydpsmJze6dTL3/x/1uL79x8/n56efv0CjRc2nYLZBhFYlZOhrtH0BoO0VIL5wUFXMPXXVyr69PQIJn+A499CL1Hq+RsIPAIfFB7ot+SbACkoaU7tvNupqO8rOAnldIqDdqXjVBTeA4Ufj9+iFAyyl2g0dBe4839BAMIe+I2Kc+47K9hYJPcEAuVSPZ0QyAfMxgKPP38+/nh+/BfDXw9omZPtMi7i1Dd2l8lqh/Ynr41bqbzNwCyCTH168PPnzx/fv7II/OfnR5yDX+CUICQhAzXLVc7GbK4i5+RpNbyf9G97jqPvfBC4KwAgFYDnZ/AIp/EpFN3CxC9VjLNheAYcoJDnuq5035H2NkWRv774OIgfX3h+/ivw9CsiCzxf2mmXjeVeNTgMou3Z9c7TPdSy7DPoi/0pABLA/KRjPD6FEHdIluGUdllplnPR4ACGuJNx8Szn1Cjx+1s09Osv9xPP/z49Pj6G0G/O3u4t1zFgDu7ciw7HSbQ1doZnGe551y/ZNhUMgcDjz//TuJOfnr4FgyQL48YzLua6Wq0WT87FgMMosnaadnWmhnk5G5bvClQIwTp4fn56xEp3/PwOk4VMyLZ/MS+Gdl0UQaDrmMZdwFA1cGGnrdeg4Zqet4dp+hSC+0gw9NnO356iNLc/e1fzYpoXzQR+sVrQPEM1/8xGSIV21Lzzu1ZorvGchsnpnQ9bPE5pErqComj64Hse2DNhXFlGs1AsFgtV52qI5rr3jlRVXWuOp62bhUJxfTEd0/pU8Xw7HqcB8bjtABcEHMM8V/MFDMO5qt2d3u2h9Xq90hzH3b3Dz7nFBWa9aexdMOawwIW/OJ2AdX+5nk+uaTVzBVDI6971Mut29W4XBP7MNPd6dY1CPp/PGXizYML0wXPcbT3BcBxs1DgEJ0ORgq/k8hi6B3sSlHK2qKI/76MeNKV59eDEkMsVcaLhTvb6drIc19++Cq7nnuHCB6fiSMIt4HewFZjw3Wqz+l5FsDN2zauqg+E8fnh0jDMDN4BX62w5/j4lAN/yDxScyan09s7Xr+ZR140mFLPaRCCz8I7r9dG8FvFT1TR8myAoCgTON1+w/bMFVzWKDlA3e4rfyANf1dVjE1ejiODf0Vwul+AC9q+4Nh0/EYZL2N5z/Y8Dtf3wb+4HTVBh8uZP8/coj/p6vVxX7+VAhUITNoPlYnk9wsOmunbObgJFSCIh3DyboV5t9yZzcFdEhO0qe+yCiQnLZfOvwP2LrutY/QRXXet8gDsEwXD+OUEigvXdDEOQZETwrdNJjeVy1eNRXQAJCprPo3wVzDebCwX4zf32fLMsy4fJQMDxAHiIimReSSZCkTgZcJFe5GCPMxaLRRM2oTwWAPOAqm4aprd3XOBbLhcGAXwnJCl8yURMmERb94QfwRrST+onZQFdgarLxb0cun40Td2CTrYsRyaoyFYWWADHvglbFpHE4WzdxQ3HMPS7QPNYzeX/BxN2+x6GoIZrAAAAAElFTkSuQmCC";

// src/client/role-picker.js
var NONE_ID = "none";
var describeRole = (role, current, t) => {
  const description = typeof role.description === "string" && role.description !== "" ? ` \u2014 ${role.description}` : "";
  return `${role.id}${description}${current ? ` \xB7 ${t("rolePickCurrent")}` : ""}`;
};
var loadLiveRole = async (sessionId, api3, strict = false) => {
  if (typeof sessionId !== "string" || sessionId === "") return null;
  try {
    const payload = await api3("GET", `/session?session=${encodeURIComponent(sessionId)}`);
    const live = payload?.liveRoleId;
    return typeof live === "string" && live !== "" ? live : null;
  } catch (error) {
    if (strict) throw error;
    return null;
  }
};
var loadRoleLabel = async (sessionId, api3) => {
  const id = await loadLiveRole(sessionId, api3, true);
  if (id === null) return null;
  const payload = await api3("GET", `/role?id=${encodeURIComponent(id)}`);
  const name = payload?.role?.name;
  return typeof name === "string" && name.trim() !== "" ? name : id;
};
var readLiveRole = async (sessionId, api3) => {
  try {
    return { known: true, id: await loadLiveRole(sessionId, api3, true) };
  } catch {
    return { known: false, id: null };
  }
};
var loadOptions = async (session, { api: api3, t }) => {
  const [state, payload] = await Promise.all([readLiveRole(session?.sessionId, api3), api3("GET", "/roles")]);
  const live = state.id;
  const catalogue = Array.isArray(payload?.roles) ? payload.roles : [];
  return [
    {
      id: NONE_ID,
      label: t("rolePickNone"),
      detail: `${t("rolePickNoneHint")}${state.known && live === null ? ` \xB7 ${t("rolePickCurrent")}` : ""}`,
      active: state.known && live === null
    },
    ...catalogue.filter((role) => role.id !== NONE_ID).map((role) => {
      const current = state.known && role.id === live;
      return {
        id: role.id,
        // The role's display name is what a human recognises; the id stays in
        // the detail line so typing either one finds the row.
        label: typeof role.name === "string" && role.name.trim() !== "" ? role.name : role.id,
        detail: describeRole(role, current, t),
        active: current
      };
    })
  ];
};
var selectRole = async (option, session, { sessions }) => {
  const sessionId = session?.sessionId;
  const face = sessions?.binding?.(sessionId)?.session ?? session;
  if (typeof face?.command !== "function") {
    throw new Error("this session cannot run commands, so a role cannot be switched from here");
  }
  const result = await face.command(`/role ${option.id}`);
  if (result?.ok === false) {
    throw new Error(result.error?.message ?? `the /role command failed: ${option.id}`);
  }
  if (result?.value?.matched === false) {
    const reason = typeof result.value.text === "string" ? result.value.text : "the command was not matched";
    throw new Error(`${reason}: /role ${option.id}`);
  }
};
var createRolePickerSpec = ({ api: api3, t, sessions }) => ({
  name: "role",
  // A session always has a role answer (possibly "none"), so the popup is never
  // unavailable; an empty library still offers the way back to the deployment
  // persona, which is exactly the state the empty text explains.
  available: () => true,
  ui: {
    kind: "popupSelect",
    // Substring matches the label AND the detail line, so an id or a fragment of
    // the description finds its role; fuzzy-label would only see the name.
    searchMode: "substring",
    searchLabels: () => ({
      placeholder: t("rolePickSearch"),
      empty: t("rolePickEmpty"),
      noResults: t("rolePickNoMatch")
    }),
    options: (session) => loadOptions(session, { api: api3, t }),
    onSelect: (option, session) => selectRole(option, session, { sessions })
  }
});
var installRolePicker = (ctx, { api: api3, t }) => {
  ctx.inject(["commandUi", "sessions"], (scope) => {
    const commandUi = scope.get("commandUi");
    const sessions = scope.get("sessions");
    if (commandUi === void 0) return;
    scope.effect(
      () => commandUi.decorate(createRolePickerSpec({ api: api3, t, sessions })),
      "persona-switcher: /role picker"
    );
  });
};

// src/client/composer-picker.jsx
var import_react3 = require("react");
var import_react_dom = require("react-dom");

// src/client/composer-preference.js
var COMPOSER_KEY = "dsh-persona-switcher:composer-shown";
var COMPOSER_EVENT = "persona-switcher:composer-changed";
var readComposerShown = () => {
  try {
    return globalThis.window?.localStorage?.getItem(COMPOSER_KEY) !== "0";
  } catch {
    return true;
  }
};
var writeComposerShown = (value) => {
  const shown = value === true;
  try {
    globalThis.window?.localStorage?.setItem(COMPOSER_KEY, shown ? "1" : "0");
  } catch {
  }
  try {
    globalThis.window?.dispatchEvent?.(new Event(COMPOSER_EVENT));
  } catch {
  }
  return shown;
};

// src/client/composer-picker.jsx
var import_jsx_runtime2 = require("react/jsx-runtime");
var nextRoleId = (roles) => {
  const used = new Set(roles.map((role) => role.id));
  let n = 1;
  while (used.has(`char${String(n).padStart(3, "0")}`)) n += 1;
  return `char${String(n).padStart(3, "0")}`;
};
var openRoleLibrary = async (slots, card, t, pluginNavigation) => {
  const location = card?.scope?.getSnapshot?.()?.value?.entryLocation;
  if (location === "plugins") {
    if (typeof pluginNavigation?.openBundle !== "function") {
      throw new Error(t("composerPluginUnavailable"));
    }
    pluginNavigation.openBundle("dsh-persona-switcher");
  } else {
    const entries = typeof slots?.entriesOfSlot === "function" ? slots.entriesOfSlot("sidebar.settings") : [];
    const store = entries[0]?.store;
    const actions = typeof store === "object" && store !== null ? store.create?.()?.actions : void 0;
    if (typeof actions?.openSection !== "function") throw new Error(t("composerSettingsUnavailable"));
    actions.openSection("persona-switcher");
  }
  card.setTab("library");
  if (card.editing !== null) return;
  await card.load();
  if (card.status === "ready" && card.editing === null) card.edit(null);
};
var STYLE = `
.ps-composer-trigger{font:inherit;font-size:13px;color:var(--dsw-alias-label-secondary,#667085);background:transparent;border:0;border-radius:8px;min-height:30px;max-width:min(160px,25vw);overflow:hidden;text-overflow:ellipsis;padding:4px 8px;white-space:nowrap;cursor:pointer;flex:none}
.ps-composer-trigger:hover,.ps-composer-trigger[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover,#eef1f6)}
.ps-composer-trigger:focus-visible,.ps-composer-popup button:focus-visible,.ps-composer-popup input:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4c78ff);outline-offset:2px}
.ps-composer-popup{position:fixed;z-index:999;box-sizing:border-box;width:min(320px,calc(100vw - 16px));max-height:calc(100vh - 24px);overflow:auto;padding:10px;border:1px solid var(--dsw-alias-border-l1,#d0d5dd);border-radius:12px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#20242c);box-shadow:0 8px 28px #0002;font:13px/1.5 system-ui,sans-serif}
.ps-composer-popup input{box-sizing:border-box;width:100%;font:inherit;padding:7px 9px;border:1px solid var(--dsw-alias-border-l1,#d0d5dd);border-radius:7px;background:transparent;color:inherit;margin-bottom:6px}
.ps-composer-popup button{box-sizing:border-box;width:100%;font:inherit;text-align:left;background:transparent;color:inherit;border:0;border-radius:7px;padding:7px 9px;cursor:pointer;overflow-wrap:anywhere}
.ps-composer-popup button:hover{background:var(--dsw-alias-interactive-bg-hover,#eef1f6)}
.ps-composer-popup button:disabled{opacity:.5;cursor:wait}
.ps-composer-popup small{display:block;color:var(--dsw-alias-label-secondary,#667085)}
.ps-composer-popup .ps-composer-add{border-top:1px solid var(--dsw-alias-border-l1,#d0d5dd);margin-top:6px;border-radius:0}
.ps-composer-popup .ps-composer-error{color:var(--dsw-alias-state-error-primary,#c52b35);overflow-wrap:anywhere}
.ps-composer-popup p{margin:8px}
`;
var listCache = /* @__PURE__ */ new Map();
function ComposerPicker({ sessionId, api: api3, t, sessions, openLibrary }) {
  const [open, setOpen] = (0, import_react3.useState)(false);
  const [rows, setRows] = (0, import_react3.useState)([]);
  const [search, setSearch] = (0, import_react3.useState)("");
  const [status, setStatus] = (0, import_react3.useState)("loading");
  const [error, setError] = (0, import_react3.useState)("");
  const [refreshFailed, setRefreshFailed] = (0, import_react3.useState)(false);
  const [busy, setBusy] = (0, import_react3.useState)(false);
  const [attempt, setAttempt] = (0, import_react3.useState)(0);
  const [roleLabel, setRoleLabel] = (0, import_react3.useState)(null);
  const [labelRefresh, setLabelRefresh] = (0, import_react3.useState)(0);
  const [position, setPosition] = (0, import_react3.useState)({ left: 8, bottom: 8 });
  const trigger = (0, import_react3.useRef)(null);
  const popup = (0, import_react3.useRef)(null);
  const searchInput = (0, import_react3.useRef)(null);
  const alive = (0, import_react3.useRef)(false);
  const pending = (0, import_react3.useRef)(false);
  const prefetching = (0, import_react3.useRef)(false);
  (0, import_react3.useEffect)(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  (0, import_react3.useEffect)(() => {
    let cancelled = false;
    let inFlight = false;
    let timer;
    let lastRevision;
    let lastRead = 0;
    const refresh = async (force = false) => {
      if (cancelled || inFlight) return;
      clearTimeout(timer);
      inFlight = true;
      let delay = 1500;
      try {
        if (document.visibilityState === "hidden") return;
        const revision = await api3("GET", "/revision").then((value) => value?.revision, () => void 0);
        if (force || revision === void 0 || revision !== lastRevision || Date.now() - lastRead >= 15e3) {
          const label = await loadRoleLabel(sessionId, api3);
          if (!cancelled) setRoleLabel(label);
          lastRead = Date.now();
          lastRevision = revision;
        }
        if (revision === void 0) delay = 5e3;
      } catch {
        delay = 5e3;
      } finally {
        inFlight = false;
        if (!cancelled) timer = setTimeout(() => void refresh(), delay);
      }
    };
    const onFocus = () => {
      void refresh(true);
    };
    void refresh(true);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [sessionId, api3, labelRefresh]);
  (0, import_react3.useLayoutEffect)(() => {
    if (!open) return;
    let cancelled = false;
    setSearch("");
    setError("");
    setRefreshFailed(false);
    const cached = listCache.get(sessionId);
    if (cached) {
      setRows(cached);
      setStatus("ready");
    } else {
      setStatus("loading");
    }
    loadOptions({ sessionId }, { api: api3, t }).then((options) => {
      if (cancelled) return;
      listCache.set(sessionId, options);
      setRows(options);
      setStatus("ready");
    }, (reason) => {
      if (cancelled) return;
      setError(String(reason.message ?? reason));
      if (cached) setRefreshFailed(true);
      else setStatus("error");
    });
    return () => {
      cancelled = true;
    };
  }, [open, attempt, sessionId, api3, t]);
  const prefetch = () => {
    if (listCache.has(sessionId) || prefetching.current) return;
    prefetching.current = true;
    loadOptions({ sessionId }, { api: api3, t }).then((options) => {
      listCache.set(sessionId, options);
      prefetching.current = false;
    }, () => {
      prefetching.current = false;
    });
  };
  (0, import_react3.useLayoutEffect)(() => {
    if (!open) return;
    const place = () => {
      const rect = trigger.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(320, window.innerWidth - 16);
      const below = rect.top < 180;
      setPosition({
        left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
        ...below ? { top: rect.bottom + 8, maxHeight: Math.max(80, window.innerHeight - rect.bottom - 16) } : { bottom: window.innerHeight - rect.top + 8, maxHeight: rect.top - 16 }
      });
    };
    const outside = (event) => {
      if (!popup.current?.contains(event.target) && !trigger.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    };
    place();
    searchInput.current?.focus();
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape, true);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape, true);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);
  const run = async (action, restoreFocus = true) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
      if (alive.current) {
        setOpen(false);
        if (restoreFocus) trigger.current?.focus();
      }
    } catch (reason) {
      if (alive.current) setError(String(reason.message ?? reason));
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  };
  const query = search.trim().toLocaleLowerCase();
  const filtered = rows.filter((row) => `${row.label} ${row.detail}`.toLocaleLowerCase().includes(query));
  const moveFocus = (event) => {
    event.stopPropagation();
    if (!["ArrowDown", "ArrowUp", "Home", "End", "Tab"].includes(event.key)) return;
    if (event.target === searchInput.current && ["Home", "End"].includes(event.key)) return;
    const controls = [...popup.current.querySelectorAll("input,button:not(:disabled)")];
    const current = controls.indexOf(document.activeElement);
    let next = current + (event.key === "ArrowUp" || event.key === "Tab" && event.shiftKey ? -1 : 1);
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = controls.length - 1;
    event.preventDefault();
    controls[(next + controls.length) % controls.length]?.focus();
  };
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("style", { children: STYLE }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
      "button",
      {
        type: "button",
        className: "ps-composer-trigger",
        ref: trigger,
        "aria-haspopup": "dialog",
        title: roleLabel ?? t("composerPersona"),
        "aria-expanded": open,
        onPointerEnter: prefetch,
        onFocus: prefetch,
        onClick: () => setOpen(!open),
        children: roleLabel ?? t("composerPersona")
      }
    ),
    open && (0, import_react_dom.createPortal)(/* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
      "div",
      {
        className: "ps-composer-popup",
        ref: popup,
        style: position,
        role: "dialog",
        "aria-label": t("composerPersona"),
        onKeyDown: moveFocus,
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
            "input",
            {
              ref: searchInput,
              value: search,
              onChange: (event) => setSearch(event.target.value),
              placeholder: t("rolePickSearch"),
              "aria-label": t("rolePickSearch")
            }
          ),
          status === "loading" && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { role: "status", children: t("loading") }),
          error && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "ps-composer-error", role: "alert", children: error }),
          (status === "error" || refreshFailed) && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", onClick: () => setAttempt(attempt + 1), children: t("composerRetry") }),
          status === "ready" && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
            filtered.map((row) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
              "button",
              {
                type: "button",
                disabled: busy,
                "aria-pressed": row.active,
                onClick: () => run(async () => {
                  await selectRole(row, { sessionId }, { sessions });
                  if (alive.current) setLabelRefresh((value) => value + 1);
                }),
                children: [
                  row.active ? "\u2713 " : "",
                  row.label,
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("small", { children: row.detail })
                ]
              },
              row.id
            )),
            rows.length === 1 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { children: t("rolePickEmpty") }),
            filtered.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { children: t("rolePickNoMatch") })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
            "button",
            {
              type: "button",
              className: "ps-composer-add",
              disabled: busy,
              onClick: () => run(openLibrary, false),
              children: [
                "\uFF0B ",
                t("composerAdd")
              ]
            }
          )
        ]
      }
    ), document.body)
  ] });
}
var installComposerPicker = (ctx, { api: api3, t, card }) => {
  ctx.inject(["sessions", "slots"], (scope) => {
    const sessions = scope.get("sessions");
    const slots = scope.get("slots");
    let disposeEntry;
    const mount = () => {
      if (disposeEntry !== void 0 || !readComposerShown()) return;
      disposeEntry = slots.inject("conversation.input.left", () => slots.register({
        name: "conversation.input.left",
        id: "persona-switcher-picker",
        order: 10,
        // dsh-meme is order 5; permission precedes this list, model follows it.
        label: () => t("composerPersona"),
        inject: (sessionId) => ({ sessionId })
      }, ({ sessionId }) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
        ComposerPicker,
        {
          sessionId,
          api: api3,
          t,
          sessions,
          openLibrary: () => openRoleLibrary(
            slots,
            card,
            t,
            // Probed at click time: pluginNavigation can appear or disappear
            // with the Plugins page, and a stale capture would point at nothing.
            typeof ctx.get === "function" ? ctx.get("pluginNavigation") : void 0
          )
        },
        sessionId
      )));
    };
    const sync = () => {
      if (readComposerShown()) {
        mount();
        return;
      }
      disposeEntry?.();
      disposeEntry = void 0;
    };
    const onPreference = () => sync();
    const onStorage = (event) => {
      if (event.key !== null && event.key !== COMPOSER_KEY) return;
      sync();
    };
    if (typeof window?.addEventListener === "function") {
      window.addEventListener(COMPOSER_EVENT, onPreference);
      window.addEventListener("storage", onStorage);
    }
    const effect = scope.effect ?? ctx.effect;
    effect(() => () => {
      if (typeof window?.removeEventListener === "function") {
        window.removeEventListener(COMPOSER_EVENT, onPreference);
        window.removeEventListener("storage", onStorage);
      }
      disposeEntry?.();
      disposeEntry = void 0;
    }, "persona-switcher: composer preference");
    sync();
  });
};

// src/client/index.jsx
var import_jsx_runtime3 = require("react/jsx-runtime");
var NS = "persona-switcher";
var CONFIG_KEY = "persona-switcher";
var ENTRY_LOCATION_VALUES = ["both", "settings", "plugins"];
var ENTRY_LOCATION_DEFAULT = "both";
var normalizeEntryLocation = (value) => ENTRY_LOCATION_VALUES.includes(value) ? value : ENTRY_LOCATION_DEFAULT;
var inject = ["slots", "locale", "configForms"];
var emptyRole = () => ({ id: "", name: "", description: "", persona: "" });
var ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
var ID_MAX_LENGTH = 64;
var PERSONA_MAX_LENGTH = 16e3;
var RESERVED_ROLE_IDS = /* @__PURE__ */ new Set(["none", "off", "list", "default"]);
var ARTWORK_ACCEPT = "image/png,image/jpeg,image/webp";
var ARTWORK_MAX_BYTES = 1024 * 1024;
var ARTWORK_MIN_EDGE = 8;
var ARTWORK_MAX_EDGE = 4096;
var readImageUpload = async (file) => {
  if (file === void 0 || file === null) return { error: "artworkFailed" };
  if (file.size > ARTWORK_MAX_BYTES) return { error: "artworkTooBig" };
  const dataUrl = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
  if (dataUrl === "") return { error: "artworkUnreadable" };
  const box = await measureDataUrl(dataUrl);
  if (box === null) return { error: "artworkUnreadable" };
  if (box.width < ARTWORK_MIN_EDGE || box.height < ARTWORK_MIN_EDGE) return { error: "artworkTooSmall" };
  if (box.width > ARTWORK_MAX_EDGE || box.height > ARTWORK_MAX_EDGE) return { error: "artworkTooLarge" };
  return { dataUrl, width: box.width, height: box.height };
};
var measureDataUrl = (dataUrl) => new Promise((resolve) => {
  const image = new Image();
  image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
  image.onerror = () => resolve(null);
  image.src = dataUrl;
});
var artworkInputs = /* @__PURE__ */ new Map();
var api2 = async (method, path, body) => {
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: body === void 0 ? void 0 : { "content-type": "application/json" },
    body: body === void 0 ? void 0 : JSON.stringify(body)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload?.error ?? `HTTP ${response.status}`);
  return payload;
};
var PersonaSwitcherCardController = class {
  /**
   * @param scope - the shared configuration form for this card's namespace.
   * @param t - the bound dictionary.
   */
  constructor(scope, t) {
    __publicField(this, "scope");
    __publicField(this, "t");
    __publicField(this, "form");
    /** The section's snapshot store, rebuilt by the form on every publish. */
    __publicField(this, "store");
    /** Role library state, projected into the store snapshot. */
    __publicField(this, "status", "loading");
    __publicField(this, "error", null);
    __publicField(this, "roles", []);
    /** Warnings the last role-library scan reported, verbatim from the Host. */
    __publicField(this, "warnings", []);
    __publicField(this, "editing", null);
    /** `true` while the editor stages a brand-new role (id still editable). */
    __publicField(this, "editingNew", false);
    __publicField(this, "busy", false);
    /** Failure text for the role_probe toggle; kept apart from the role editor's error. */
    __publicField(this, "exposeToolError", null);
    /** Failure text for the entry-placement control; kept apart from every other error. */
    __publicField(this, "entryLocationError", null);
    /** Composer picker switch, mirrored from the client-side key. */
    __publicField(this, "composerShown", true);
    /** Master mascot switch, mirrored from the client-side key. */
    __publicField(this, "mascotShown", true);
    /** Mascot size multiplier, mirrored from the client-side key. */
    __publicField(this, "mascotSize", 1);
    /** Animation preference for the role-switch turn: 'system' | 'always' | 'never'. */
    __publicField(this, "mascotMotion", "system");
    /** Which tab of the page is showing: `general` | `library`. */
    __publicField(this, "tab", "general");
    /** Role id waiting for a delete confirmation, or `null`. */
    __publicField(this, "confirming", null);
    /** Role id waiting for a "clear the artwork" confirmation, or `null`. */
    __publicField(this, "confirmingArt", null);
    /** Latest load wins; an older response never overwrites a newer one. */
    __publicField(this, "generation", 0);
    this.scope = scope;
    this.t = t;
    this.form = new SettingsFormModel(scope, [settingsTextField("defaultRole")]);
    this.store = this.form.bind(() => this.projection());
    this.composerShown = readComposerShown();
    this.mascotShown = readShown();
    this.mascotSize = readSize();
    this.mascotMotion = readMotion();
    void this.load();
  }
  /** Build the section's state from the form's field reads and the library. */
  projection() {
    return {
      ...this.form.shell(),
      // The committed value, read from the scope the same way `exposeTool` is. The
      // role list below highlights it, and the form field alone cannot answer: its
      // draft only holds what the person clicked.
      // The form field itself, kept in the snapshot so the client simulation can
      // prove the descriptor is registered even though the picker reads the
      // committed value below.
      defaultRole: this.form.field("defaultRole"),
      defaultRoleValue: String(this.scope.getSnapshot?.()?.value?.defaultRole ?? ""),
      // The optional chain has to cover `getSnapshot` itself, not just its
      // result: this runs inside the store's publish (a render path), so a form
      // model without a snapshot would throw while the settings screen paints.
      exposeTool: this.scope.getSnapshot?.()?.value?.exposeTool ?? true,
      entryLocation: normalizeEntryLocation(this.scope.getSnapshot?.()?.value?.entryLocation),
      entryLocationError: this.entryLocationError,
      status: this.status,
      error: this.error,
      roles: this.roles,
      warnings: this.warnings,
      editing: this.editing === null ? null : { ...this.editing },
      editingNew: this.editingNew,
      busy: this.busy,
      exposeToolError: this.exposeToolError,
      tab: this.tab,
      confirming: this.confirming,
      confirmingArt: this.confirmingArt,
      composerShown: this.composerShown,
      mascotShown: this.mascotShown,
      mascotSize: this.mascotSize,
      mascotMotion: this.mascotMotion
    };
  }
  /** Switch the visible page tab and drop any pending confirmation. */
  setTab(tab) {
    if (tab !== "general" && tab !== "library") return;
    this.tab = tab;
    this.confirming = null;
    this.confirmingArt = null;
    this.form.publish();
  }
  /** Ask the row for a delete confirmation before `remove` runs. */
  setConfirming(id) {
    this.confirming = id;
    this.confirmingArt = null;
    this.form.publish();
  }
  /** Back out of a pending delete confirmation. */
  cancelConfirm() {
    this.confirming = null;
    this.form.publish();
  }
  /**
   * Ask before removing a role's artwork.
   *
   * Clearing is one click and cannot be undone from the page — the files are
   * pruned, so the picture has to be imported again. Deleting a role, which is
   * the more destructive of the two, already asks; this one answers `DELETE
   * /mascot` on a mis-click.
   */
  setConfirmingArt(id) {
    this.confirmingArt = id;
    this.confirming = null;
    this.form.publish();
  }
  /** Back out of a pending artwork removal. */
  cancelConfirmArt() {
    this.confirmingArt = null;
    this.form.publish();
  }
  /** Update one staged editor field and republish the section snapshot. */
  patchEditing(field, value) {
    if (this.editing === null) return;
    this.editing = { ...this.editing, [field]: value };
    this.form.publish();
  }
  /**
   * Refresh the role library. A failed refresh keeps the last good rows and
   * surfaces the error text.
   */
  async load() {
    const generation = ++this.generation;
    this.status = "loading";
    this.error = null;
    this.confirming = null;
    this.form.publish();
    try {
      const payload = await api2("GET", "/roles");
      if (generation !== this.generation) return;
      this.status = "ready";
      this.roles = Array.isArray(payload?.roles) ? payload.roles : [];
      this.warnings = Array.isArray(payload?.warnings) ? payload.warnings.filter((warning) => typeof warning === "string") : [];
    } catch (error) {
      if (generation !== this.generation) return;
      this.status = "error";
      this.error = error.message;
    }
    this.form.publish();
  }
  /** Begin editing a role; `null` prepares a new-role row. */
  edit(role) {
    this.editing = role === null ? emptyRole() : { ...role };
    this.editingNew = role === null;
    this.tab = "library";
    this.confirming = null;
    this.form.publish();
  }
  /** Drop the editor without writing. */
  cancelEdit() {
    this.editing = null;
    this.editingNew = false;
    this.form.publish();
  }
  /** Write the staged editor row through the role library. */
  async commitEdit() {
    if (this.editing === null) return;
    const target = this.editingNew && this.editing.id.trim() === "" ? { ...this.editing, id: nextRoleId(this.roles) } : this.editing;
    this.busy = true;
    this.error = null;
    this.form.publish();
    try {
      if (this.editingNew) {
        const payload = await api2("GET", "/roles");
        if (!Array.isArray(payload?.roles)) throw new Error(this.t("composerLibraryUnavailable"));
        if (payload.roles.some((role) => role.id === target.id.trim())) {
          throw new Error(this.t("roleIdExists"));
        }
      }
      await api2("POST", "/role", this.editingNew ? { ...target, createOnly: true } : target);
      this.editing = null;
      this.editingNew = false;
      await this.load();
    } catch (error) {
      this.error = error.message;
      this.form.publish();
    } finally {
      this.busy = false;
      this.form.publish();
    }
  }
  /** Delete a role through the role library. */
  async remove(role) {
    this.busy = true;
    this.error = null;
    this.confirming = null;
    this.form.publish();
    try {
      await api2("DELETE", `/role?id=${encodeURIComponent(role.id)}`);
      await this.load();
    } catch (error) {
      this.error = error.message;
      this.form.publish();
    } finally {
      this.busy = false;
      this.form.publish();
    }
  }
  /** Toggle the role_probe tool exposure through the volatile settings field. */
  async setExposeTool(value) {
    this.busy = true;
    this.exposeToolError = null;
    this.form.publish();
    try {
      const accepted = await this.scope.set("exposeTool", value);
      if (accepted === false) this.exposeToolError = this.t("saveFailed");
    } catch (error) {
      this.exposeToolError = String(error?.message ?? error);
    } finally {
      this.busy = false;
      this.form.publish();
    }
  }
  /**
   * Move the entry between the Settings page and the Plugins page.
   *
   * The Host Config field is volatile, so the write lands and every mounted
   * surface (Settings, the Plugins page, and the registration sync) follows
   * the accepted value without reloading the Host row.
   */
  async setEntryLocation(value) {
    if (!ENTRY_LOCATION_VALUES.includes(value)) return;
    if (value === normalizeEntryLocation(this.scope.getSnapshot?.()?.value?.entryLocation)) return;
    this.busy = true;
    this.entryLocationError = null;
    this.form.publish();
    try {
      const accepted = await this.scope.set("entryLocation", value);
      if (accepted === false) this.entryLocationError = this.t("saveFailed");
    } catch (error) {
      this.entryLocationError = String(error?.message ?? error);
    } finally {
      this.busy = false;
      this.form.publish();
    }
  }
  /**
   * Import artwork for one role.
   *
   * The role row is patched from the upload response rather than reloaded: the
   * response already carries the freshly stamped URL, and a reload would also
   * throw away an editor the user has open on another row.
   *
   * @param role - the role the artwork belongs to.
   * @param file - the picked image file.
   */
  async importArtwork(role, file) {
    this.busy = true;
    this.error = null;
    this.form.publish();
    try {
      const image = await readImageUpload(file);
      if (image.error !== void 0) throw new Error(this.t(image.error));
      const payload = await api2("POST", `/mascot?role=${encodeURIComponent(role.id)}`, {
        image: image.dataUrl,
        box: `${image.width}x${image.height}`
      });
      this.patchRoleMascot(role.id, payload.mascot ?? null);
      broadcast(CHANGED_EVENT);
    } catch (error) {
      this.error = error.message;
    } finally {
      this.busy = false;
      this.form.publish();
    }
  }
  /** Remove one role's artwork. */
  async clearArtwork(role) {
    this.busy = true;
    this.error = null;
    this.confirmingArt = null;
    this.form.publish();
    try {
      await api2("DELETE", `/mascot?role=${encodeURIComponent(role.id)}`);
      this.patchRoleMascot(role.id, null);
      broadcast(CHANGED_EVENT);
    } catch (error) {
      this.error = error.message;
    } finally {
      this.busy = false;
      this.form.publish();
    }
  }
  /** Replace one row's artwork in place and republish. */
  patchRoleMascot(id, mascot) {
    this.roles = this.roles.map((role) => role.id === id ? { ...role, mascot } : role);
    this.form.publish();
  }
  /**
   * Flip the on-screen mascot master switch.
   *
   * The value is client-side (one browser, one screen), so it goes to
   * `localStorage`, and the mascot — a `shell.overlay` entry in this same
   * bundle — learns about it from the broadcast, not from a re-render of this page.
   */
  setMascotShown(value) {
    this.mascotShown = value === true;
    try {
      window.localStorage.setItem(SHOWN_KEY, this.mascotShown ? "1" : "0");
    } catch {
    }
    broadcast(SHOWN_EVENT);
    this.form.publish();
  }
  /**
   * Show or hide the composer persona picker.
   *
   * This is a browser preference, like the mascot switch: the picker lives in
   * this same bundle, hears the broadcast, and mounts or unmounts its slot cell.
   */
  setComposerShown(value) {
    this.composerShown = writeComposerShown(value);
    this.form.publish();
  }
  /** Re-read the composer preference after another window changes it. */
  syncComposerState() {
    const shown = readComposerShown();
    if (shown === this.composerShown) return;
    this.composerShown = shown;
    this.form.publish();
  }
  /** Rescale the on-screen mascot. */
  setMascotSize(value) {
    this.mascotSize = writeSize(value);
    broadcast(SIZE_EVENT);
    this.form.publish();
  }
  /**
   * Set the animation preference for the role-switch turn.
   *
   * The mascot itself needs no broadcast — it reads the key at the moment a
   * switch happens — but a second settings surface must not keep showing the old
   * choice, so this follows the same broadcast pattern as the switch and size.
   */
  setMascotMotion(value) {
    this.mascotMotion = writeMotion(value);
    broadcast(MOTION_EVENT);
    this.form.publish();
  }
  /** Send the mascot back to its default corner and forget where it was. */
  resetMascotPos() {
    clearPos();
    broadcast(POS_EVENT);
  }
  /**
   * Re-read the mascot controls from their keys and republish.
   *
   * They can be changed outside this page — another window, or this same page in
   * another tab — and a control that shows a stale value would write that stale
   * value back on the next click.
   */
  syncMascotState() {
    const shown = readShown();
    const size = readSize();
    const motion = readMotion();
    if (shown === this.mascotShown && size === this.mascotSize && motion === this.mascotMotion) return;
    this.mascotShown = shown;
    this.mascotSize = size;
    this.mascotMotion = motion;
    this.form.publish();
  }
  /**
   * Build the face the section's slot registration injects.
   * @returns the snapshot hook, the form actions, and the shared controller.
   */
  inject() {
    return {
      controller: this,
      hooks: { snapshot: this.store },
      t: this.t,
      ...this.form.actions()
    };
  }
  /** Release subscriptions and queued writes. */
  dispose() {
    this.generation += 1;
    return this.form.dispose();
  }
};
var initialOf = (role) => {
  const source = String(role.name || role.id || "").trim();
  return source.length === 0 ? "?" : source[0].toUpperCase();
};
var REPO_URL = "https://github.com/yupaoa/dsh-persona-switcher";
var ISSUES_URL = `${REPO_URL}/issues`;
var RepoIcon = () => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("svg", { width: "14", height: "14", viewBox: "0 0 16 16", "aria-hidden": "true", fill: "currentColor", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "M8 .2a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38l-.01-1.49c-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.4 7.4 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48l-.01 2.2c0 .21.15.46.55.38A8.01 8.01 0 0 0 8 .2Z" }) });
var FeedbackIcon = () => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
  "svg",
  {
    width: "14",
    height: "14",
    viewBox: "0 0 16 16",
    "aria-hidden": "true",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.4",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "M6.8 3.5H3.6a1 1 0 0 0-1 1v7.9a1 1 0 0 0 1 1h7.9a1 1 0 0 0 1-1V9.2" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "M9.8 2.2h4v4M13.6 2.4 7.9 8.1" })
    ]
  }
);
var STYLE_ID2 = "persona-switcher-settings-style";
var STYLE_TEXT2 = `
.dsh-panel.ps-page {
  --ps-surface: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.10));
  --ps-surface-2: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.16));
  --ps-raised: var(--dsw-alias-bg-layer-3, rgba(255, 255, 255, 0.16));
  --ps-base: var(--dsw-alias-bg-base, rgba(0, 0, 0, 0.16));
  --ps-border: var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.26));
  --ps-border-soft: var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.16));
  --ps-ink: var(--dsw-alias-label-primary, inherit);
  --ps-ink-2: var(--dsw-alias-label-secondary, rgba(128, 128, 128, 0.92));
  --ps-ink-3: var(--dsw-alias-label-tertiary, rgba(128, 128, 128, 0.72));
  --ps-accent: var(--dsw-alias-brand-primary, #3b82f6);
  --ps-hover: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.12));
  --ps-danger: #e5484d;
  --ps-radius: 14px;
  --ps-radius-sm: 9px;
  --ps-ease: cubic-bezier(0.16, 1, 0.3, 1);

  display: flex;
  flex-direction: column;
  gap: 14px;
  width: 100%;
  color: var(--ps-ink);
  font-family: var(--dsw-font-family, inherit);
}

/* \u2500\u2500 Header: title + role count, one-liner left, scope meta right \u2500\u2500 */
.dsh-panel.ps-page .ps-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}
.dsh-panel.ps-page .ps-head__titlerow {
  display: flex;
  align-items: center;
  gap: 9px;
}
.dsh-panel.ps-page .ps-head__title {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 0.01em;
  color: var(--ps-ink);
}
.dsh-panel.ps-page .ps-head__count {
  min-width: 24px;
  height: 21px;
  padding: 0 8px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ps-ink-2);
  background: var(--ps-surface-2);
  border: 1px solid var(--ps-border-soft);
}
.dsh-panel.ps-page .ps-head__version {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--ps-ink-3);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.01em;
}
/* Sized in ems so it scales with the button's own font size. An absolute
   "inset: 0" variant filled the frame only when the button happened to be the
   positioned ancestor \u2014 it is not, so the picture escaped the pill. */
.dsh-panel.ps-page .ps-foot__avatar {
  width: 1.7em;
  height: 1.7em;
  border-radius: 50%;
  object-fit: cover;
  margin-left: 3px;
}
.dsh-panel.ps-page .ps-foot {
  display: flex;
  justify-content: center;
  padding: 2px 0 6px;
}
.dsh-panel.ps-page .ps-head__links {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: 4px;
}
.dsh-panel.ps-page .ps-head__sub {
  margin: 5px 0 0;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--ps-ink-3);
}

/* \u2500\u2500 Segmented tab bar with a sliding pill \u2500\u2500 */
.dsh-panel.ps-page .ps-tabs {
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1fr;
  padding: 3px;
  border-radius: 11px;
  background: var(--ps-surface);
  border: 1px solid var(--ps-border);
  overflow: hidden;
}
.dsh-panel.ps-page .ps-tabs__pill {
  position: absolute;
  top: 3px;
  left: 3px;
  bottom: 3px;
  width: calc((100% - 6px) / 2);
  border-radius: 8px;
  background: var(--ps-raised);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.10);
  transition: transform 220ms var(--ps-ease);
  will-change: transform;
}
.dsh-panel.ps-page .ps-tabs__pill.is-second {
  transform: translateX(100%);
}
.dsh-panel.ps-page .ps-tab {
  position: relative;
  z-index: 1;
  height: 30px;
  border: 0;
  background: transparent;
  border-radius: 8px;
  cursor: pointer;
  white-space: nowrap;
  font-size: 12.5px;
  font-weight: 500;
  font-family: inherit;
  color: var(--ps-ink-3);
  transition: color 140ms var(--ps-ease);
}
.dsh-panel.ps-page .ps-tab:hover {
  color: var(--ps-ink);
}
.dsh-panel.ps-page .ps-tab[aria-selected='true'] {
  color: var(--ps-ink);
  font-weight: 650;
}
.dsh-panel.ps-page .ps-tab:focus-visible {
  outline: 2px solid var(--ps-accent);
  outline-offset: -2px;
}

/* \u2500\u2500 Panels: fade + settle on tab switch \u2500\u2500 */
.dsh-panel.ps-page .ps-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  animation: ps-panel-in 180ms var(--ps-ease);
}
/* A panel stays mounted (its form holds an unsaved draft) and is hidden instead:
   the display: flex above would otherwise beat the hidden attribute, which the UA
   stylesheet expresses as a weaker display: none. */
.dsh-panel.ps-page .ps-panel[hidden] {
  display: none;
}
@keyframes ps-panel-in {
  from { opacity: 0; transform: translateY(4px); }
}

/* \u2500\u2500 Cards \u2500\u2500 */
.dsh-panel.ps-page .ps-card {
  background: var(--ps-surface);
  border: 1px solid var(--ps-border);
  border-radius: var(--ps-radius);
  overflow: hidden;
}
.dsh-panel.ps-page .ps-card__titlerow {
  display: flex;
  align-items: center;
  gap: 8px;
}
.dsh-panel.ps-page .ps-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding: 14px 16px 0;
}
.dsh-panel.ps-page .ps-card__head h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 650;
  color: var(--ps-ink);
}
.dsh-panel.ps-page .ps-card__head p {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--ps-ink-3);
}
.dsh-panel.ps-page .ps-card__body {
  padding: 12px 16px 16px;
  display: flex;
  flex-direction: column;
}
.dsh-panel.ps-page .ps-card__body--flush {
  padding: 6px 8px 8px;
}
.dsh-panel.ps-page .ps-card__foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 0 16px 16px;
}

/* \u2500\u2500 Label-left / control-right rows \u2500\u2500 */
.dsh-panel.ps-page .ps-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  min-height: 36px;
  padding: 5px 0;
}
.dsh-panel.ps-page .ps-row__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.dsh-panel.ps-page .ps-row__label {
  font-size: 13.5px;
  font-weight: 550;
  color: var(--ps-ink);
}
.dsh-panel.ps-page .ps-row__hint {
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--ps-ink-3);
}

/* \u2500\u2500 Role rows \u2500\u2500 */
.dsh-panel.ps-page .ps-role {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 8px;
  border-radius: 10px;
  transition: background-color 140ms var(--ps-ease);
}
.dsh-panel.ps-page .ps-role:hover {
  background: var(--ps-hover);
}
.dsh-panel.ps-page .ps-role + .ps-role {
  border-top: 1px solid var(--ps-border-soft);
}
.dsh-panel.ps-page .ps-role__avatar {
  flex: 0 0 auto;
  width: 34px;
  height: 34px;
  border-radius: 11px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 14.5px;
  font-weight: 700;
  color: #fff;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  background: linear-gradient(135deg, var(--ps-accent), #7c5cff);
  user-select: none;
}
/* The artwork thumbnail replaces the initial box once a role has a mascot, so a
   row keeps exactly one leading slot whatever the role's state is. */
.dsh-panel.ps-page .ps-role__thumb {
  flex: 0 0 auto;
  width: 34px;
  height: 34px;
  border-radius: 11px;
  object-fit: cover;
  background: var(--ps-hover);
  border: 1px solid var(--ps-border-soft);
}
.dsh-panel.ps-page .ps-role__tag {
  flex: 0 0 auto;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--ps-accent);
  background: var(--ps-hover);
}
/* \u2500\u2500 Range slider (the mascot size control) \u2500\u2500 */
.dsh-panel.ps-page .ps-slider {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 0 0 auto;
}
.dsh-panel.ps-page .ps-slider input[type='range'] {
  width: 148px;
  accent-color: var(--ps-accent);
  cursor: pointer;
}
.dsh-panel.ps-page .ps-slider input[type='range']:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}
.dsh-panel.ps-page .ps-slider__value {
  min-width: 42px;
  text-align: right;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--ps-ink-3);
}
/* \u2500\u2500 Segmented three-way choice (the animation preference) \u2500\u2500
   Same vocabulary as the page's tab bar: a track, a sliding pill, flat buttons
   on top. Three columns, so the pill steps a third of the track per choice. */
.dsh-panel.ps-page .ps-seg {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  padding: 3px;
  border-radius: 11px;
  background: var(--ps-surface);
  border: 1px solid var(--ps-border);
  overflow: hidden;
  flex: 0 0 auto;
}
.dsh-panel.ps-page .ps-seg__pill {
  position: absolute;
  top: 3px;
  left: 3px;
  bottom: 3px;
  width: calc((100% - 6px) / 3);
  border-radius: 8px;
  background: var(--ps-raised);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.10);
  transition: transform 220ms var(--ps-ease);
  will-change: transform;
}
.dsh-panel.ps-page .ps-seg__btn {
  position: relative;
  z-index: 1;
  height: 28px;
  border: 0;
  background: transparent;
  border-radius: 8px;
  cursor: pointer;
  white-space: nowrap;
  padding: 0 10px;
  font-size: 12px;
  font-family: inherit;
  color: var(--ps-ink-3);
  transition: color 140ms var(--ps-ease);
}
.dsh-panel.ps-page .ps-seg__btn:hover {
  color: var(--ps-ink);
}
.dsh-panel.ps-page .ps-seg__btn[aria-pressed='true'] {
  color: var(--ps-ink);
  font-weight: 650;
}
.dsh-panel.ps-page .ps-seg__btn:focus-visible {
  outline: 2px solid var(--ps-accent);
  outline-offset: -2px;
}
.dsh-panel.ps-page .ps-seg__btn:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
.dsh-panel.ps-page .ps-note {
  margin: 6px 0 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--ps-ink-3);
}
.dsh-panel.ps-page .ps-role__text {
  flex: 1 1 auto;
  min-width: 0;
}
.dsh-panel.ps-page .ps-role__name {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ps-ink);
}
.dsh-panel.ps-page .ps-role__name > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-panel.ps-page .ps-role__id {
  flex: 0 0 auto;
  font-family: var(--dsl-terminal-font, ui-monospace, SFMono-Regular, Consolas, monospace);
  font-size: 10.5px;
  font-weight: 500;
  color: var(--ps-ink-3);
  background: var(--ps-surface-2);
  border: 1px solid var(--ps-border-soft);
  padding: 1px 6px;
  border-radius: 6px;
}
.dsh-panel.ps-page .ps-role__desc {
  margin-top: 2px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--ps-ink-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-panel.ps-page .ps-role__actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 6px;
}
.dsh-panel.ps-page .ps-confirm {
  font-size: 12px;
  color: var(--ps-danger);
}
/* Danger affordance for delete buttons, scoped so the host ghost style wins
   only where we ask for it (two classes beat the module's single class). */
.dsh-panel.ps-page .ps-card .ps-danger-btn {
  color: var(--ps-danger);
}
.dsh-panel.ps-page .ps-card .ps-danger-btn:hover:not(:disabled) {
  background: rgba(229, 72, 77, 0.14);
}

/* \u2500\u2500 Empty & loading states \u2500\u2500 */
.dsh-panel.ps-page .ps-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 34px 16px 30px;
  text-align: center;
}
.dsh-panel.ps-page .ps-empty__icon {
  width: 46px;
  height: 46px;
  border-radius: 15px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ps-accent);
  background: var(--ps-surface-2);
  border: 1px solid var(--ps-border-soft);
}
.dsh-panel.ps-page .ps-empty__title {
  margin: 6px 0 0;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ps-ink-2);
}
.dsh-panel.ps-page .ps-empty__hint {
  margin: 0 0 8px;
  font-size: 12px;
  line-height: 1.55;
  color: var(--ps-ink-3);
}
.dsh-panel.ps-page .ps-skel-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dsh-panel.ps-page .ps-skel {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 8px;
}
.dsh-panel.ps-page .ps-skel__avatar {
  width: 34px;
  height: 34px;
  border-radius: 11px;
  background: var(--ps-surface-2);
}
.dsh-panel.ps-page .ps-skel__lines {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.dsh-panel.ps-page .ps-skel__lines i {
  display: block;
  height: 11px;
  border-radius: 7px;
  background: var(--ps-surface-2);
}
.dsh-panel.ps-page .ps-skel__lines i:first-child { width: 34%; }
.dsh-panel.ps-page .ps-skel__lines i:last-child { width: 58%; }
.dsh-panel.ps-page .ps-skel,
.dsh-panel.ps-page .ps-skel__avatar,
.dsh-panel.ps-page .ps-skel__lines i {
  position: relative;
  overflow: hidden;
}
.dsh-panel.ps-page .ps-skel::after,
.dsh-panel.ps-page .ps-skel__avatar::after,
.dsh-panel.ps-page .ps-skel__lines i::after {
  content: '';
  position: absolute;
  inset: 0;
  transform: translateX(-100%);
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.14), transparent);
  animation: ps-shimmer 1.5s infinite;
}
@keyframes ps-shimmer {
  100% { transform: translateX(100%); }
}
.dsh-panel.ps-page .ps-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

/* \u2500\u2500 Error banner \u2500\u2500 */
.dsh-panel.ps-page .ps-error {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0 0 8px;
  padding: 8px 12px;
  border-radius: var(--ps-radius-sm);
  font-size: 12.5px;
  line-height: 1.5;
  color: #ff8589;
  background: rgba(229, 72, 77, 0.12);
  border: 1px solid rgba(229, 72, 77, 0.36);
}

/* \u2500\u2500 Role-library scan warnings \u2500\u2500 */
.dsh-panel.ps-page .ps-warnings {
  margin: 0 0 8px;
  padding: 8px 12px;
  border-radius: var(--ps-radius-sm);
  font-size: 12.5px;
  line-height: 1.5;
  background: rgba(245, 158, 11, 0.12);
  border: 1px solid rgba(245, 158, 11, 0.36);
}
.dsh-panel.ps-page .ps-warnings summary {
  cursor: pointer;
  font-weight: 600;
}
.dsh-panel.ps-page .ps-warnings ul {
  margin: 8px 0 0;
  padding-left: 18px;
  overflow-wrap: anywhere;
}

/* \u2500\u2500 Editor fields \u2500\u2500 */
.dsh-panel.ps-page .ps-fields {
  display: flex;
  flex-direction: column;
  gap: 13px;
}
.dsh-panel.ps-page .ps-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin: 0;
}
.dsh-panel.ps-page .ps-field__label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ps-ink-2);
}
.dsh-panel.ps-page .ps-input,
.dsh-panel.ps-page .ps-textarea {
  width: 100%;
  box-sizing: border-box;
  font-family: inherit;
  font-size: 13px;
  line-height: 1.5;
  color: var(--ps-ink);
  background: var(--ps-base);
  border: 1px solid var(--ps-border);
  border-radius: var(--ps-radius-sm);
  padding: 7px 10px;
  outline: none;
  transition: border-color 140ms var(--ps-ease), box-shadow 140ms var(--ps-ease);
}
.dsh-panel.ps-page .ps-textarea {
  min-height: 150px;
  resize: vertical;
  line-height: 1.6;
}
.dsh-panel.ps-page .ps-input:focus,
.dsh-panel.ps-page .ps-textarea:focus {
  border-color: var(--ps-accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--ps-accent) 24%, transparent);
}
.dsh-panel.ps-page .ps-input:disabled,
.dsh-panel.ps-page .ps-textarea:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.dsh-panel.ps-page .ps-input.is-invalid,
.dsh-panel.ps-page .ps-textarea.is-invalid {
  border-color: var(--ps-danger);
}
.dsh-panel.ps-page .ps-field__hint {
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--ps-ink-3);
}
.dsh-panel.ps-page .ps-field__hint.is-error {
  color: var(--ps-danger);
}

/* \u2500\u2500 Default-role picker: closed, one row with the committed value; opened, the
   same searchable list the composer's picker shows. A card of one-line options
   beats a free-text id field: nothing to spell, and "no persona" is a visible
   choice rather than an empty box. \u2500\u2500 */
.dsh-panel.ps-page .ps-defaults__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.dsh-panel.ps-page .ps-defaults__trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--ps-border-soft);
  border-radius: 10px;
  background: var(--ps-surface);
  color: var(--ps-ink);
  text-align: left;
  cursor: pointer;
}
.dsh-panel.ps-page .ps-defaults__trigger:hover:not(:disabled) {
  border-color: var(--ps-border);
  background: var(--ps-hover);
}
.dsh-panel.ps-page .ps-defaults__trigger:disabled {
  cursor: default;
  opacity: 0.65;
}
.dsh-panel.ps-page .ps-defaults__trigger-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.dsh-panel.ps-page .ps-defaults__chevron {
  opacity: 0.55;
  font-size: 12px;
}
.dsh-panel.ps-page .ps-defaults {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.dsh-panel.ps-page .ps-defaults__search {
  width: 100%;
  box-sizing: border-box;
  padding: 8px 10px;
  border: 1px solid var(--ps-border);
  border-radius: 8px;
  background: var(--ps-base);
  color: var(--ps-ink);
  font-size: 13px;
}
.dsh-panel.ps-page .ps-defaults__search:focus {
  outline: none;
  border-color: var(--ps-accent);
}
.dsh-panel.ps-page .ps-defaults__list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 320px;
  overflow-y: auto;
  padding-right: 2px;
}
.dsh-panel.ps-page .ps-defaults__option {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--ps-border-soft);
  border-radius: 10px;
  background: var(--ps-surface);
  color: var(--ps-ink);
  text-align: left;
  cursor: pointer;
}
.dsh-panel.ps-page .ps-defaults__option:hover {
  border-color: var(--ps-border);
  background: var(--ps-hover);
}
.dsh-panel.ps-page .ps-defaults__option.is-active {
  border-color: var(--ps-accent);
  background: color-mix(in oklab, var(--ps-accent) 12%, transparent);
}
.dsh-panel.ps-page .ps-defaults__name {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 600;
}
.dsh-panel.ps-page .ps-defaults__check {
  display: inline-block;
  width: 1em;
  color: var(--ps-accent);
}
.dsh-panel.ps-page .ps-defaults__detail {
  font-size: 12px;
  opacity: 0.72;
  line-height: 1.45;
}
.dsh-panel.ps-page .ps-defaults__empty {
  margin: 4px 2px 0;
  font-size: 12px;
  opacity: 0.72;
}
.dsh-panel.ps-page .ps-defaults__note {
  margin: 8px 0 0;
  font-size: 12px;
  opacity: 0.72;
}

/* \u2500\u2500 Owned controls: markup/behaviour copied from the host's Button and
   Switch, renamed under the plugin prefix and kept on host theme tokens. \u2500\u2500 */
.dsh-panel.ps-page .ps-btn {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border: none;
  border-radius: var(--dsw-radius-md);
  cursor: pointer;
  font-size: 14px;
  line-height: 22px;
  color: var(--dsw-alias-label-primary);
  background: transparent;
  padding: 0 14px;
}
.dsh-panel.ps-page .ps-btn:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}
.dsh-panel.ps-page .ps-btn--md { height: 36px; }
.dsh-panel.ps-page .ps-btn--sm {
  height: 28px;
  font-size: 12px;
  line-height: 18px;
  padding: 0 10px;
  border-radius: var(--dsw-radius-sm);
}
.dsh-panel.ps-page .ps-btn--primary {
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground);
}
@media (hover: hover) {
  .dsh-panel.ps-page .ps-btn--primary:hover:not(:disabled) {
    background: var(--dsw-alias-button-primary-hover);
  }
  .dsh-panel.ps-page .ps-btn--ghost:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
  .dsh-panel.ps-page .ps-btn--outline:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.dsh-panel.ps-page .ps-btn--ghost:active:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-active);
}
.dsh-panel.ps-page .ps-btn--outline {
  border: 0.5px solid transparent;
  background: transparent;
  box-shadow: inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsh-button-outline-color, var(--dsw-alias-border-l3));
}
.dsh-panel.ps-page .ps-btn__icon {
  display: inline-flex;
  width: 16px;
  height: 16px;
  align-items: center;
  justify-content: center;
}
.dsh-panel.ps-page .ps-switch {
  box-sizing: border-box;
  position: relative;
  flex: 0 0 auto;
  width: 36px;
  height: 20px;
  padding: 2px;
  border: 0;
  border-radius: 999px;
  corner-shape: round;
  background: var(--dsw-alias-border-l3);
  cursor: pointer;
}
.dsh-panel.ps-page .ps-switch[aria-checked='true'] {
  background: var(--dsw-alias-brand-primary);
}
.dsh-panel.ps-page .ps-switch:disabled {
  cursor: default;
  opacity: 0.5;
}
.dsh-panel.ps-page .ps-switch:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.dsh-panel.ps-page .ps-switch__thumb {
  display: block;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  corner-shape: round;
  background: var(--dsw-alias-label-primary-foreground);
  transition: transform 120ms ease;
}
.dsh-panel.ps-page .ps-switch[aria-checked='false'] .ps-switch__thumb {
  background: var(--dsw-alias-switch-thumb);
}
.dsh-panel.ps-page .ps-switch[aria-checked='true'] .ps-switch__thumb {
  transform: translateX(16px);
}

@media (prefers-reduced-motion: reduce) {
  .dsh-panel.ps-page .ps-panel { animation: none; }
  .dsh-panel.ps-page .ps-tabs__pill { transition: none; }
  .dsh-panel.ps-page .ps-seg__pill { transition: none; }
  .dsh-panel.ps-page .ps-skel::after,
  .dsh-panel.ps-page .ps-skel__avatar::after,
  .dsh-panel.ps-page .ps-skel__lines i::after { animation: none; }
}
`;
var PS_ICON_VIEWBOX = "0 0 16 16";
var PS_ICON_PARTS = [
  ["path", { d: "M3.4 6.2V4.8a1.7 1.7 0 0 1 1.7-1.7h5.8a1.7 1.7 0 0 1 1.7 1.7v1.4c0 4-2.15 7.2-4.6 7.2S3.4 10.2 3.4 6.2Z" }],
  ["circle", { cx: "6.15", cy: "7.35", r: "0.75", fill: "currentColor", stroke: "none" }],
  ["circle", { cx: "9.85", cy: "7.35", r: "0.75", fill: "currentColor", stroke: "none" }],
  ["path", { d: "M6.2 10.1q1.8 1.6 3.6 0" }]
];
var PersonaNavIcon = ({ size = 16 }) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
  "svg",
  {
    viewBox: PS_ICON_VIEWBOX,
    width: size,
    height: size,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.4",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": "true",
    focusable: "false",
    children: PS_ICON_PARTS.map(([tag, props], index) => (0, import_react4.createElement)(tag, { key: index, ...props }))
  }
);
var EntryPlacementCard = ({ controller, t, state }) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "ps-card", children: [
  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "ps-card__head", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { children: t("entryLocationTitle") }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { children: t("entryLocationHint") })
  ] }) }),
  /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-card__body", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-seg", role: "group", "aria-label": t("entryLocationTitle"), children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
        "span",
        {
          className: "ps-seg__pill",
          style: { transform: `translateX(${ENTRY_LOCATION_VALUES.indexOf(state.entryLocation) * 100}%)` },
          "aria-hidden": "true"
        }
      ),
      ENTRY_LOCATION_VALUES.map((value) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
        "button",
        {
          type: "button",
          className: "ps-seg__btn",
          "aria-pressed": state.entryLocation === value,
          disabled: !state.writable || state.busy,
          onClick: () => controller.setEntryLocation(value),
          children: t(`entryLocation${value[0].toUpperCase()}${value.slice(1)}`)
        },
        value
      ))
    ] }),
    !state.writable && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "ps-defaults__note", children: t("overridden") }),
    state.entryLocationError !== null && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { className: "ps-error", role: "alert", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { "aria-hidden": "true", children: "\u26A0" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: state.entryLocationError })
    ] })
  ] })
] });
var PersonaSwitcherPanel = (props) => {
  const { controller, t, useSnapshot, surface = "settings" } = props;
  if (controller === void 0 || useSnapshot === void 0 || t === void 0) return null;
  const isSettingsSurface = surface === "settings";
  const styleId = isSettingsSurface ? STYLE_ID2 : `${STYLE_ID2}-plugin`;
  const state = useSnapshot((value) => value);
  const {
    roles,
    warnings,
    editing,
    busy,
    error,
    exposeToolError,
    exposeTool,
    entryLocation,
    tab,
    confirming,
    confirmingArt,
    status,
    editingNew,
    composerShown,
    mascotShown,
    mascotSize,
    mascotMotion
  } = state;
  const showPanel = isSettingsSurface || entryLocation !== "settings";
  const idPrefix = (0, import_react4.useId)();
  const tabRefs = (0, import_react4.useRef)({});
  (0, import_react4.useEffect)(() => {
    const onStored = (event) => {
      if (event.key !== void 0 && event.key !== null && event.key !== SHOWN_KEY && event.key !== SIZE_KEY && event.key !== MOTION_KEY && event.key !== COMPOSER_KEY) {
        return;
      }
      controller.syncMascotState();
      controller.syncComposerState();
    };
    window.addEventListener("storage", onStored);
    window.addEventListener(SHOWN_EVENT, onStored);
    window.addEventListener(SIZE_EVENT, onStored);
    window.addEventListener(MOTION_EVENT, onStored);
    window.addEventListener(COMPOSER_EVENT, onStored);
    return () => {
      window.removeEventListener("storage", onStored);
      window.removeEventListener(SHOWN_EVENT, onStored);
      window.removeEventListener(SIZE_EVENT, onStored);
      window.removeEventListener(MOTION_EVENT, onStored);
      window.removeEventListener(COMPOSER_EVENT, onStored);
    };
  }, [controller]);
  const onEditField = (field) => (event) => controller.patchEditing(field, event.target.value);
  const tabs = [
    {
      value: "general",
      id: `${idPrefix}-tab-general`,
      panel: `${idPrefix}-panel-general`,
      label: t("tabGeneral")
    },
    {
      value: "library",
      id: `${idPrefix}-tab-library`,
      panel: `${idPrefix}-panel-library`,
      label: t("tabLibrary")
    }
  ];
  const onTabKeyDown = (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = tab === "general" ? "library" : "general";
    controller.setTab(next);
    tabRefs.current[next]?.focus();
  };
  const idText = editing === null ? "" : editing.id;
  const idSuggestion = nextRoleId(roles);
  const draftId = idText.trim();
  const idInvalid = editingNew && draftId !== "" && (!ID_PATTERN.test(draftId) || draftId.length > ID_MAX_LENGTH || RESERVED_ROLE_IDS.has(draftId));
  const nameInvalid = editing === null || String(editing.name ?? "").trim() === "";
  const personaText = String(editing?.persona ?? "");
  const personaInvalid = editing === null || personaText.trim() === "" || personaText.length > PERSONA_MAX_LENGTH;
  const pluginVersion = false ? "" : "0.7.0";
  const committedDefault = String(state.defaultRoleValue ?? "");
  const [pickedDefault, setPickedDefault] = (0, import_react4.useState)(null);
  const [listOpen, setListOpen] = (0, import_react4.useState)(false);
  const [search, setSearch] = (0, import_react4.useState)("");
  const [busySave, setBusySave] = (0, import_react4.useState)(false);
  const [saveError, setSaveError] = (0, import_react4.useState)("");
  (0, import_react4.useEffect)(() => {
    setPickedDefault(null);
  }, [committedDefault]);
  const draftDefault = pickedDefault ?? committedDefault;
  const defaultDirty = draftDefault !== committedDefault;
  const chosenDefault = roles.find((role) => role.id === committedDefault) ?? null;
  const defaultOptions = [
    { id: "", label: t("defaultNone"), detail: t("defaultNoneHint") },
    ...roles.map((role) => ({
      id: role.id,
      label: String(role.name ?? role.id),
      detail: `${role.id}${role.description ? ` \u2014 ${role.description}` : ""}`
    }))
  ];
  const searchText = search.trim().toLocaleLowerCase();
  const visibleDefaults = searchText === "" ? defaultOptions : defaultOptions.filter(
    (option) => `${option.label} ${option.detail}`.toLocaleLowerCase().includes(searchText)
  );
  const openDefaultList = () => {
    setPickedDefault(null);
    setSearch("");
    setSaveError("");
    setListOpen(true);
  };
  const chooseDefault = (id) => {
    setPickedDefault(id);
    props.edit("defaultRole", id);
  };
  const cancelDefaultList = () => {
    props.discard();
    setPickedDefault(null);
    setSearch("");
    setSaveError("");
    setListOpen(false);
  };
  const saveDefaultList = async () => {
    if (busySave) return;
    setBusySave(true);
    setSaveError("");
    try {
      const outcome = await props.save();
      if (outcome?.ok !== true) {
        setSaveError(outcome?.error || t("saveFailed"));
        return;
      }
      setPickedDefault(null);
      setSearch("");
      setListOpen(false);
    } catch (reason) {
      setSaveError(String(reason?.message ?? reason));
    } finally {
      setBusySave(false);
    }
  };
  const roleLibrary = /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "ps-card", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-card__head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-card__titlerow", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { children: t("library") }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-head__count", title: t("countRoles"), children: roles.length })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { children: t("libraryHint") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Button, { variant: "primary", size: "sm", disabled: busy, onClick: () => controller.edit(null), children: t("add") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-card__body ps-card__body--flush", children: [
      warnings.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("details", { className: "ps-warnings", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("summary", { children: [
          t("libraryWarnings"),
          " (",
          warnings.length,
          ")"
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("ul", { children: warnings.map((warning, index) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("li", { children: warning }, index)) })
      ] }),
      error !== null && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { className: "ps-error", role: "alert", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { "aria-hidden": "true", children: "\u26A0" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: error })
      ] }),
      status === "loading" && roles.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "ps-skel-list", "aria-hidden": "true", children: [0, 1, 2].map((row) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-skel", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-skel__avatar" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "ps-skel__lines", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("i", {}),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("i", {})
          ] })
        ] }, row)) }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-sr", role: "status", children: t("loading") })
      ] }),
      roles.map((role) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-role", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "input",
          {
            ref: (node) => {
              if (node === null) artworkInputs.delete(role.id);
              else artworkInputs.set(role.id, node);
            },
            type: "file",
            accept: ARTWORK_ACCEPT,
            className: "ps-sr",
            "aria-label": t("mascotImport"),
            onChange: (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file !== void 0) void controller.importArtwork(role, file);
            }
          }
        ),
        role.mascot?.image ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("img", { className: "ps-role__thumb", src: role.mascot.image, alt: "", decoding: "async" }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-role__avatar", "aria-hidden": "true", children: initialOf(role) }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-role__text", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-role__name", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: role.name }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("code", { className: "ps-role__id", children: role.id }),
            role.mascot?.image ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-role__tag", children: t("mascotTag") }) : null
          ] }),
          role.description ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "ps-role__desc", children: role.description }) : null
        ] }),
        confirming === role.id ? /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-role__actions", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-confirm", children: t("confirmDelete") }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            Button,
            {
              size: "sm",
              variant: "outline",
              className: "ps-danger-btn",
              disabled: busy,
              onClick: () => controller.remove(role),
              children: t("delete")
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Button, { size: "sm", disabled: busy, onClick: () => controller.cancelConfirm(), children: t("cancel") })
        ] }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-role__actions", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            Button,
            {
              size: "sm",
              variant: "outline",
              disabled: busy,
              onClick: () => artworkInputs.get(role.id)?.click(),
              children: role.mascot?.image ? t("mascotReplace") : t("mascotImport")
            }
          ),
          role.mascot?.image ? confirmingArt === role.id ? /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
              Button,
              {
                size: "sm",
                className: "ps-danger-btn",
                disabled: busy,
                onClick: () => void controller.clearArtwork(role),
                children: t("mascotClear")
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Button, { size: "sm", disabled: busy, onClick: () => controller.cancelConfirmArt(), children: t("cancel") })
          ] }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            Button,
            {
              size: "sm",
              variant: "outline",
              disabled: busy,
              onClick: () => controller.setConfirmingArt(role.id),
              children: t("mascotClear")
            }
          ) : null,
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Button, { size: "sm", disabled: busy, onClick: () => controller.edit(role), children: t("edit") }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            Button,
            {
              size: "sm",
              className: "ps-danger-btn",
              disabled: busy,
              onClick: () => controller.setConfirming(role.id),
              children: t("delete")
            }
          )
        ] })
      ] }, role.id)),
      status === "ready" && roles.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-empty", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-empty__icon", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("svg", { width: "22", height: "22", viewBox: "0 0 24 24", fill: "none", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            "path",
            {
              d: "M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4L12 3z",
              fill: "currentColor"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "M18.5 15.5l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6z", fill: "currentColor", opacity: "0.65" })
        ] }) }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "ps-empty__title", children: t("rolesEmpty") }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "ps-empty__hint", children: t("rolesEmptyHint") }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Button, { variant: "primary", size: "sm", disabled: busy, onClick: () => controller.edit(null), children: t("add") })
      ] })
    ] })
  ] });
  const editor = editing === null ? null : /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "ps-card", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "ps-card__head", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { children: editingNew ? t("addTitle") : t("editTitle") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { children: t("editorHint") })
    ] }) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-card__body", children: [
      error !== null && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { className: "ps-error", role: "alert", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { "aria-hidden": "true", children: "\u26A0" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: error })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-fields", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { className: "ps-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-field__label", children: t("fieldId") }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            "input",
            {
              className: idInvalid ? "ps-input is-invalid" : "ps-input",
              value: editing.id,
              disabled: !editingNew || busy,
              placeholder: editingNew ? idSuggestion : "whale-girl",
              onChange: onEditField("id")
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: idInvalid ? "ps-field__hint is-error" : "ps-field__hint", children: idInvalid ? t("invalidRole") : t("fieldIdHint") })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { className: "ps-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-field__label", children: t("fieldName") }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            "input",
            {
              className: nameInvalid ? "ps-input is-invalid" : "ps-input",
              value: editing.name,
              disabled: busy,
              onChange: onEditField("name")
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { className: "ps-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-field__label", children: t("fieldDescription") }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            "input",
            {
              className: "ps-input",
              value: editing.description,
              disabled: busy,
              onChange: onEditField("description")
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { className: "ps-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-field__label", children: t("fieldPersona") }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            "textarea",
            {
              className: personaInvalid ? "ps-textarea is-invalid" : "ps-textarea",
              value: editing.persona,
              disabled: busy,
              onChange: onEditField("persona")
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: personaInvalid ? "ps-field__hint is-error" : "ps-field__hint", children: personaInvalid ? t("invalidPersona") : t("fieldPersonaHint") })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-card__foot", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
        Button,
        {
          variant: "primary",
          disabled: busy || idInvalid || nameInvalid || personaInvalid,
          onClick: () => controller.commitEdit(),
          children: busy ? t("saving") : t("save")
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Button, { disabled: busy, onClick: () => controller.cancelEdit(), children: t("cancel") })
    ] })
  ] });
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "dsh-panel ps-page", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("style", { id: styleId, children: STYLE_TEXT2 }),
    isSettingsSurface && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("header", { className: "ps-head", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-head__titlerow", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h2", { className: "ps-head__title", children: t("nav") }),
        pluginVersion !== "" && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "ps-head__version", title: `${t("versionLabel")} ${pluginVersion}`, children: [
          "v",
          pluginVersion
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-head__links", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            Button,
            {
              variant: "outline",
              size: "sm",
              "aria-label": t("repo"),
              icon: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(RepoIcon, {}),
              onClick: () => window.open(REPO_URL, "_blank", "noreferrer"),
              children: t("repo")
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            Button,
            {
              variant: "outline",
              size: "sm",
              "aria-label": t("issues"),
              icon: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(FeedbackIcon, {}),
              onClick: () => window.open(ISSUES_URL, "_blank", "noreferrer"),
              children: t("issues")
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "ps-head__sub", children: t("subtitle") })
    ] }) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(EntryPlacementCard, { controller, t, state }),
    showPanel && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-tabs", role: "tablist", "aria-label": t("nav"), children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "span",
          {
            className: tab === "library" ? "ps-tabs__pill is-second" : "ps-tabs__pill",
            "aria-hidden": "true"
          }
        ),
        tabs.map((item) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "button",
          {
            type: "button",
            className: "ps-tab",
            role: "tab",
            id: item.id,
            ref: (node) => {
              tabRefs.current[item.value] = node;
            },
            "aria-selected": tab === item.value,
            "aria-controls": item.panel,
            tabIndex: tab === item.value ? 0 : -1,
            onClick: () => controller.setTab(item.value),
            onKeyDown: onTabKeyDown,
            children: item.label
          },
          item.value
        ))
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
        "div",
        {
          className: "ps-panel",
          role: "tabpanel",
          id: tabs[0].panel,
          "aria-labelledby": tabs[0].id,
          hidden: tab !== "general",
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "ps-card", children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-card__head", children: [
                /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { children: [
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { children: t("defaultRole") }),
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { children: t("defaultRoleHint") })
                ] }),
                listOpen && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-defaults__actions", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                    Button,
                    {
                      size: "sm",
                      className: "ps-danger-btn",
                      disabled: busySave,
                      onClick: cancelDefaultList,
                      children: t("cancel")
                    }
                  ),
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                    Button,
                    {
                      variant: "primary",
                      size: "sm",
                      disabled: busySave || state.saving || !defaultDirty,
                      onClick: saveDefaultList,
                      children: busySave ? t("saving") : t("save")
                    }
                  )
                ] })
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-card__body", children: [
                listOpen ? /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-defaults", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                    "input",
                    {
                      className: "ps-defaults__search",
                      type: "search",
                      value: search,
                      placeholder: t("rolePickSearch"),
                      "aria-label": t("rolePickSearch"),
                      onChange: (event) => setSearch(event.target.value)
                    }
                  ),
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-defaults__list", role: "radiogroup", "aria-label": t("defaultRole"), children: [
                    visibleDefaults.map((option) => {
                      const active = draftDefault === option.id;
                      return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
                        "button",
                        {
                          type: "button",
                          role: "radio",
                          "aria-checked": active,
                          className: `ps-defaults__option${active ? " is-active" : ""}`,
                          onClick: () => chooseDefault(option.id),
                          children: [
                            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "ps-defaults__name", children: [
                              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-defaults__check", "aria-hidden": "true", children: active ? "\u2713" : "" }),
                              option.label
                            ] }),
                            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("small", { className: "ps-defaults__detail", children: option.detail })
                          ]
                        },
                        option.id === "" ? "__none" : option.id
                      );
                    }),
                    visibleDefaults.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "ps-defaults__empty", children: t("rolePickNoMatch") })
                  ] })
                ] }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
                  "button",
                  {
                    type: "button",
                    className: "ps-defaults__trigger",
                    "aria-haspopup": "dialog",
                    disabled: !state.writable,
                    onClick: openDefaultList,
                    children: [
                      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "ps-defaults__trigger-text", children: [
                        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-defaults__name", children: chosenDefault === null ? t("defaultNone") : String(chosenDefault.name ?? chosenDefault.id) }),
                        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("small", { className: "ps-defaults__detail", children: chosenDefault === null ? t("defaultNoneHint") : `${chosenDefault.id}${chosenDefault.description ? ` \u2014 ${chosenDefault.description}` : ""}` })
                      ] }),
                      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-defaults__chevron", "aria-hidden": "true", children: "\u25BE" })
                    ]
                  }
                ),
                !state.writable && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "ps-defaults__note", children: t("overridden") }),
                (saveError !== "" || state.failed) && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { className: "ps-error", role: "alert", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { "aria-hidden": "true", children: "\u26A0" }),
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: saveError || t("saveFailed") })
                ] })
              ] })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "ps-card", children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "ps-card__head", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { children: [
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { children: t("toolCard") }),
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { children: t("exposeToolHint") })
              ] }) }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-card__body", children: [
                /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-row", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "ps-row__text", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-row__label", children: t("exposeTool") }) }),
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                    Switch,
                    {
                      checked: exposeTool,
                      label: t("exposeTool"),
                      disabled: !state.writable || busy,
                      onChange: (value) => controller.setExposeTool(value)
                    }
                  )
                ] }),
                exposeToolError !== null && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { className: "ps-error", role: "alert", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { "aria-hidden": "true", children: "\u26A0" }),
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: exposeToolError })
                ] })
              ] })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "ps-card", children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "ps-card__head", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { children: [
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { children: t("composerCard") }),
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { children: t("composerCardHint") })
              ] }) }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "ps-card__body", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-row", children: [
                /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-row__text", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-row__label", children: t("composerShown") }),
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-row__hint", children: t("composerShownHint") })
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                  Switch,
                  {
                    checked: composerShown,
                    label: t("composerShown"),
                    onChange: (value) => controller.setComposerShown(value)
                  }
                )
              ] }) })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "ps-card", children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "ps-card__head", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { children: [
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { children: t("mascotCard") }),
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { children: t("mascotCardHint") })
              ] }) }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-card__body", children: [
                /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-row", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-row__text", children: [
                    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-row__label", children: t("mascotShown") }),
                    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-row__hint", children: t("mascotShownHint") })
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                    Switch,
                    {
                      checked: mascotShown,
                      label: t("mascotShown"),
                      onChange: (value) => controller.setMascotShown(value)
                    }
                  )
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-row", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-row__text", children: [
                    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("label", { className: "ps-row__label", htmlFor: `${idPrefix}-mascot-size`, children: t("mascotSize") }),
                    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-row__hint", children: t("mascotSizeHint") })
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-slider", children: [
                    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                      "input",
                      {
                        id: `${idPrefix}-mascot-size`,
                        type: "range",
                        min: SIZE_MIN,
                        max: SIZE_MAX,
                        step: "0.05",
                        value: mascotSize,
                        "aria-valuetext": `${mascotSize}\xD7`,
                        disabled: !mascotShown,
                        onChange: (event) => controller.setMascotSize(clampSize(event.target.value))
                      }
                    ),
                    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("output", { className: "ps-slider__value", htmlFor: `${idPrefix}-mascot-size`, children: [
                      mascotSize,
                      "\xD7"
                    ] })
                  ] })
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-row", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-row__text", children: [
                    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-row__label", children: t("mascotMotion") }),
                    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-row__hint", children: t("mascotMotionHint") })
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-seg", role: "group", "aria-label": t("mascotMotion"), children: [
                    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                      "span",
                      {
                        className: "ps-seg__pill",
                        style: { transform: `translateX(${MOTION_VALUES.indexOf(mascotMotion) * 100}%)` },
                        "aria-hidden": "true"
                      }
                    ),
                    MOTION_VALUES.map((value) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                      "button",
                      {
                        type: "button",
                        className: "ps-seg__btn",
                        "aria-pressed": mascotMotion === value,
                        onClick: () => controller.setMascotMotion(value),
                        children: t(`mascotMotion${value[0].toUpperCase()}${value.slice(1)}`)
                      },
                      value
                    ))
                  ] })
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-row", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "ps-row__text", children: [
                    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-row__label", children: t("mascotPosition") }),
                    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "ps-row__hint", children: t("mascotPositionHint") })
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                    Button,
                    {
                      size: "sm",
                      variant: "outline",
                      disabled: !mascotShown,
                      onClick: () => controller.resetMascotPos(),
                      children: t("mascotResetPos")
                    }
                  )
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "ps-note", children: t("mascotWhere") })
              ] })
            ] })
          ]
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
        "div",
        {
          className: "ps-panel",
          role: "tabpanel",
          id: tabs[1].panel,
          "aria-labelledby": tabs[1].id,
          hidden: tab !== "library",
          children: editor ?? roleLibrary
        }
      ),
      tab === "general" && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "ps-foot", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
        Button,
        {
          variant: "outline",
          size: "sm",
          icon: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { "aria-hidden": "true", children: "\u2B50" }),
          onClick: () => window.open(REPO_URL, "_blank", "noreferrer"),
          children: [
            t("star"),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
              "img",
              {
                className: "ps-foot__avatar",
                src: STAR_AVATAR,
                alt: "",
                "aria-hidden": "true"
              }
            )
          ]
        }
      ) })
    ] })
  ] });
};
function apply(ctx) {
  const t = ctx.locale.bind(NS);
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), "persona-switcher: dictionaries");
  installRolePicker(ctx, { api: api2, t });
  ctx.effect(() => installMascot(ctx, t), "persona-switcher: mascot");
  const card = new PersonaSwitcherCardController(ctx.configForms.get(CONFIG_KEY), t);
  installComposerPicker(ctx, { api: api2, t, card });
  let settingsSlot = false;
  let iconSlot = false;
  let pluginSlot = false;
  let disposeSection = null;
  let disposeIcon = null;
  let disposePlugin = null;
  const currentLocation = () => normalizeEntryLocation(card.scope.getSnapshot?.()?.value?.entryLocation);
  const unmount = (disposer) => {
    if (disposer !== null) disposer();
    return null;
  };
  const syncSettings = () => {
    if ((currentLocation() === "both" || currentLocation() === "settings") && settingsSlot) {
      disposeSection ?? (disposeSection = ctx.slots.register(
        {
          name: "settings.section",
          id: "persona-switcher",
          order: 15,
          label: () => t("nav"),
          inject: () => ({ ...card.inject(), surface: "settings" })
        },
        PersonaSwitcherPanel
      ));
    } else {
      disposeSection = unmount(disposeSection);
    }
    if ((currentLocation() === "both" || currentLocation() === "settings") && iconSlot) {
      disposeIcon ?? (disposeIcon = ctx.slots.register({ name: "settings.section.icon", id: "persona-switcher" }, PersonaNavIcon));
    } else {
      disposeIcon = unmount(disposeIcon);
    }
  };
  const syncPlugin = () => {
    if (pluginSlot) {
      disposePlugin ?? (disposePlugin = ctx.slots.register(
        {
          name: "plugins.bundle.config",
          key: "dsh-persona-switcher",
          inject: () => ({ ...card.inject(), surface: "plugin" })
        },
        PersonaSwitcherPanel
      ));
    } else {
      disposePlugin = unmount(disposePlugin);
    }
  };
  const syncEntries = () => {
    syncSettings();
    syncPlugin();
  };
  ctx.slots.inject("settings.section", () => {
    settingsSlot = true;
    syncSettings();
    return () => {
      settingsSlot = false;
      disposeSection = unmount(disposeSection);
    };
  });
  ctx.slots.inject("settings.section.icon", () => {
    iconSlot = true;
    syncSettings();
    return () => {
      iconSlot = false;
      disposeIcon = unmount(disposeIcon);
    };
  });
  ctx.slots.inject("plugins.bundle.config", () => {
    pluginSlot = true;
    syncPlugin();
    return () => {
      pluginSlot = false;
      disposePlugin = unmount(disposePlugin);
    };
  });
  ctx.effect(() => {
    const off = card.scope.subscribe(syncEntries);
    return () => {
      off();
      disposeSection = unmount(disposeSection);
      disposeIcon = unmount(disposeIcon);
      disposePlugin = unmount(disposePlugin);
      card.dispose();
    };
  }, "persona-switcher: form subscription");
}
var zh = {
  composerPersona: "\u4EBA\u8BBE",
  composerAdd: "\u6DFB\u52A0\u4EBA\u8BBE",
  composerRetry: "\u91CD\u8BD5",
  composerSettingsUnavailable: "\u65E0\u6CD5\u6253\u5F00\u8BBE\u7F6E\uFF0C\u8BF7\u624B\u52A8\u6253\u5F00 \u8BBE\u7F6E \u2192 \u4EBA\u8BBE\u5207\u6362 \u2192 \u89D2\u8272\u5E93\u3002",
  composerPluginUnavailable: "\u65E0\u6CD5\u6253\u5F00\u63D2\u4EF6\u9875\uFF0C\u8BF7\u624B\u52A8\u6253\u5F00 \u63D2\u4EF6 \u2192 Persona Switcher \u2192 \u89D2\u8272\u5E93\u3002",
  composerLibraryUnavailable: "\u89D2\u8272\u5E93\u6682\u4E0D\u53EF\u7528\uFF0C\u8BF7\u5237\u65B0\u540E\u91CD\u8BD5\u3002",
  roleIdExists: "\u8FD9\u4E2A ID \u5DF2\u5B58\u5728\uFF0C\u8BF7\u6362\u4E00\u4E2A ID\uFF1B\u7F16\u8F91\u5DF2\u6709\u89D2\u8272\u8BF7\u4ECE\u89D2\u8272\u5E93\u6253\u5F00\u3002",
  nav: "\u4EBA\u8BBE\u5207\u6362",
  subtitle: "\u65B0\u4F1A\u8BDD\u7684\u9ED8\u8BA4\u4EBA\u8BBE\uFF0C\u4EE5\u53CA\u53EF\u5207\u6362\u89D2\u8272\u7684\u96C6\u4E2D\u7BA1\u7406\u3002",
  repo: "GitHub",
  issues: "\u95EE\u9898\u53CD\u9988",
  star: "\u987A\u624B\u7559\u9897 Star\u5427\uFF0C\u4F5C\u8005\u4ECA\u5929\u80FD\u591A\u5403\u4E00\u4E2A\u9E21\u817F ~\u611F\u8C22\u5927\u5BB6\u7684\u652F\u6301",
  versionLabel: "\u63D2\u4EF6\u7248\u672C",
  countRoles: "\u89D2\u8272\u6570",
  tabGeneral: "\u5E38\u89C4",
  tabLibrary: "\u89D2\u8272\u5E93",
  defaultRole: "\u9ED8\u8BA4\u89D2\u8272",
  defaultRoleHint: "\u65B0\u4F1A\u8BDD\u5728\u672A\u6307\u5B9A\u89D2\u8272\u65F6\u7ED1\u5B9A\u7684\u4EBA\u8BBE\u3002\u9009\u300C\u4E0D\u4F7F\u7528\u4EBA\u8BBE\u300D\u5219\u53EA\u4FDD\u7559\u90E8\u7F72\u4EBA\u8BBE\u3002",
  defaultNone: "\u4E0D\u4F7F\u7528\u4EBA\u8BBE",
  defaultNoneHint: "none \u2014 \u53EA\u4F7F\u7528\u90E8\u7F72\u4EBA\u8BBE\uFF0C\u4E0D\u7ED1\u5B9A\u4EFB\u4F55\u89D2\u8272",
  toolCard: "\u6A21\u578B\u5DE5\u5177",
  exposeTool: "\u66B4\u9732 role_probe \u5DE5\u5177",
  exposeToolHint: "\u5F00\u542F\u540E\uFF0C\u6A21\u578B\u53EF\u901A\u8FC7 role_probe \u5DE5\u5177\u67E5\u770B\u5F53\u524D\u7ED1\u5B9A\u89D2\u8272\u3001\u53EF\u7528\u89D2\u8272\u5217\u8868\u4E0E\u5DF2\u6CE8\u518C\u6307\u4EE4\u3002\u4F60\u53EF\u4EE5\u8BA9\u6A21\u578B\u81EA\u67E5\u5F53\u524D\u4F1A\u8BDD\u72B6\u6001\u3002",
  entryLocationTitle: "\u5165\u53E3\u5C55\u793A\u4F4D\u7F6E",
  entryLocationHint: "\u9009\u62E9\u4EBA\u8BBE\u5207\u6362\u5165\u53E3\u7684\u5C55\u793A\u4F4D\u7F6E\uFF08\u81F3\u5C11\u4FDD\u7559\u4E00\u5904\uFF0C\u9632\u6B62\u65E0\u6CD5\u6253\u5F00\u9762\u677F\uFF09\u3002",
  entryLocationBoth: "\u4E24\u8FB9\u663E\u793A",
  entryLocationSettings: "\u4EC5\u8BBE\u7F6E\u9875",
  entryLocationPlugins: "\u4EC5\u63D2\u4EF6\u9875",
  library: "\u89D2\u8272\u5E93",
  libraryHint: "\u89D2\u8272\u4FDD\u5B58\u5728\u670D\u52A1\u7AEF roles-dir \u6307\u5411\u7684\u76EE\u5F55\uFF1B\u6B64\u5904\u7F16\u8F91\u7ACB\u5373\u751F\u6548\u3002",
  libraryWarnings: "\u626B\u63CF\u63D0\u9192",
  loading: "\u6B63\u5728\u8BFB\u53D6\u89D2\u8272\u5E93\u2026",
  rolesEmpty: "\u8FD8\u6CA1\u6709\u89D2\u8272",
  rolesEmptyHint: "\u65B0\u589E\u7B2C\u4E00\u4E2A\u89D2\u8272\uFF0C\u4E4B\u540E\u5C31\u80FD\u7528 /role \u5728\u4F1A\u8BDD\u4E2D\u5207\u6362\u3002",
  confirmDelete: "\u786E\u8BA4\u5220\u9664\uFF1F",
  edit: "\u7F16\u8F91",
  delete: "\u5220\u9664",
  add: "\u65B0\u589E\u89D2\u8272",
  addTitle: "\u65B0\u589E\u89D2\u8272",
  editTitle: "\u7F16\u8F91\u89D2\u8272",
  editorHint: "\u4FDD\u5B58\u540E\u7ACB\u5373\u5199\u5165\u670D\u52A1\u7AEF\u89D2\u8272\u76EE\u5F55\u5E76\u5BF9\u65B0\u4F1A\u8BDD\u751F\u6548\u3002",
  fieldId: "id",
  fieldIdHint: "\u5C0F\u5199\u5B57\u6BCD / \u6570\u5B57 / \u8FDE\u5B57\u7B26\uFF1B\u521B\u5EFA\u540E\u4E0D\u53EF\u4FEE\u6539\u3002",
  fieldName: "\u540D\u79F0",
  fieldDescription: "\u63CF\u8FF0",
  fieldPersona: "\u4EBA\u8BBE",
  fieldPersonaHint: "\u5199\u5165\u65B0\u4F1A\u8BDD\u7684\u7CFB\u7EDF\u63D0\u793A\u8BCD\uFF08system prompt\uFF09\u3002",
  invalidRole: "\u65E0\u6548\u7684\u89D2\u8272 id",
  invalidPersona: "\u4EBA\u8BBE\u6B63\u6587\u4E0D\u80FD\u4E3A\u7A7A\u2014\u2014\u6CA1\u6709\u6B63\u6587\u7684\u89D2\u8272\u6587\u4EF6\u4F1A\u88AB\u5FFD\u7565\u3002",
  save: "\u4FDD\u5B58",
  cancel: "\u53D6\u6D88",
  saveFailed: "\u4FDD\u5B58\u5931\u8D25",
  saving: "\u4FDD\u5B58\u4E2D\u2026",
  overridden: "\u5DF2\u7531\u90E8\u7F72\u914D\u7F6E\u8986\u76D6",
  composerCard: "\u8F93\u5165\u6846",
  composerCardHint: "\u63A7\u5236\u5BF9\u8BDD\u8F93\u5165\u6846\u4E0B\u65B9\u7684\u89D2\u8272\u5165\u53E3\u3002",
  composerShown: "\u5F00\u542F\u8F93\u5165\u6846\u300C\u4EBA\u8BBE\u300D\u9009\u62E9\u5668",
  composerShownHint: "\u5173\u95ED\u540E\u8F93\u5165\u6846\u4E0B\u65B9\u4E0D\u518D\u663E\u793A\u300C\u4EBA\u8BBE\u300D\u6309\u94AE\uFF0C/role \u547D\u4EE4\u548C\u5DF2\u7ED1\u5B9A\u7684\u4EBA\u8BBE\u4E0D\u53D7\u5F71\u54CD\u3002\u4EC5\u5F71\u54CD\u672C\u673A\u3002",
  mascotAria: "\u5F53\u524D\u89D2\u8272\u5409\u7965\u7269",
  mascotCard: "\u5C4F\u5E55\u5409\u7965\u7269",
  mascotCardHint: "\u4E3A\u89D2\u8272\u5BFC\u5165\u7ACB\u7ED8\u540E\uFF0C\u5F53\u524D\u4F1A\u8BDD\u7684\u89D2\u8272\u4F1A\u4EE5\u5409\u7965\u7269\u5F62\u5F0F\u51FA\u73B0\u5728\u754C\u9762\u4E0A\uFF0C\u53EF\u62D6\u5230\u4F60\u559C\u6B22\u7684\u4F4D\u7F6E\u3002",
  mascotShown: "\u663E\u793A\u5409\u7965\u7269",
  mascotShownHint: "\u5173\u6389\u540E\u754C\u9762\u7ACB\u523B\u5E72\u51C0\uFF0C\u4E5F\u4E0D\u4F1A\u6709\u4EFB\u4F55\u76F8\u5173\u8BF7\u6C42\u3002\u4EC5\u5F71\u54CD\u672C\u673A\u663E\u793A\u3002",
  mascotSize: "\u5927\u5C0F",
  mascotSizeHint: "\u7F29\u653E\u7ACB\u7ED8\uFF0C\u4E0D\u6539\u53D8\u5B83\u7684\u6BD4\u4F8B\u3002",
  mascotMotion: "\u5207\u6362\u52A8\u753B",
  mascotMotionHint: '\u89D2\u8272\u5207\u6362\u65F6\u7ACB\u7ED8\u7684\u7FFB\u8F6C\u52A8\u753B\u3002\u9009"\u59CB\u7EC8"\u53EF\u65E0\u89C6\u7CFB\u7EDF\u52A8\u753B\u8BBE\u7F6E\u3002',
  mascotMotionSystem: "\u8DDF\u968F\u7CFB\u7EDF",
  mascotMotionAlways: "\u59CB\u7EC8\u5F00",
  mascotMotionNever: "\u59CB\u7EC8\u5173",
  mascotPosition: "\u4F4D\u7F6E",
  mascotPositionHint: "\u5409\u7965\u7269\u62D6\u5230\u54EA\u5C31\u5F85\u5728\u54EA\uFF0C\u4E0D\u4F1A\u81EA\u52A8\u5438\u9644\u8FB9\u7F18\u3002",
  mascotResetPos: "\u56DE\u5230\u9ED8\u8BA4\u4F4D\u7F6E",
  mascotWhere: "\u5409\u7965\u7269\u53EA\u5728\u4F1A\u8BDD\u754C\u9762\u51FA\u73B0\uFF0C\u5E76\u4E14\u53EA\u5728\u8BE5\u4F1A\u8BDD\u7684\u89D2\u8272\u7ED1\u5B9A\u4E86\u7ACB\u7ED8\u65F6\u663E\u793A\u3002",
  mascotTag: "\u6709\u7ACB\u7ED8",
  mascotImport: "\u5BFC\u5165\u7ACB\u7ED8",
  mascotReplace: "\u6362\u4E00\u5F20",
  mascotClear: "\u6E05\u9664\u7ACB\u7ED8",
  artworkFailed: "\u7ACB\u7ED8\u4E0A\u4F20\u5931\u8D25",
  artworkTooBig: "\u56FE\u7247\u592A\u5927\u4E86\uFF0C\u8BF7\u538B\u7F29\u5230 1 MB \u4EE5\u5185",
  artworkTooSmall: "\u56FE\u7247\u592A\u5C0F\u4E86\uFF0C\u81F3\u5C11\u9700\u8981 8\xD78 \u50CF\u7D20",
  artworkTooLarge: "\u56FE\u7247\u5C3A\u5BF8\u592A\u5927\uFF0C\u5355\u8FB9\u4E0D\u80FD\u8D85\u8FC7 4096 \u50CF\u7D20",
  artworkUnreadable: "\u8FD9\u5F20\u56FE\u7247\u65E0\u6CD5\u8BFB\u53D6\uFF0C\u8BF7\u6362 png / jpeg / webp",
  rolePickSearch: "\u641C\u7D22\u89D2\u8272\u2026",
  rolePickEmpty: "\u89D2\u8272\u5E93\u91CC\u8FD8\u6CA1\u6709\u89D2\u8272\uFF0C\u5148\u5230\u8BBE\u7F6E\u9875\u65B0\u589E\u4E00\u4E2A\u3002",
  rolePickNoMatch: "\u6CA1\u6709\u5339\u914D\u7684\u89D2\u8272\u3002",
  rolePickNone: "none \xB7 \u4F7F\u7528\u90E8\u7F72\u4EBA\u8BBE",
  rolePickNoneHint: "\u4E0D\u7ED1\u5B9A\u89D2\u8272",
  rolePickCurrent: "\u5F53\u524D"
};
var en = {
  composerPersona: "Persona",
  composerAdd: "Add persona",
  composerRetry: "Retry",
  composerSettingsUnavailable: "Cannot open Settings. Open Settings \u2192 Persona Switcher \u2192 Role library manually.",
  composerPluginUnavailable: "Cannot open the Plugins page. Open Plugins \u2192 Persona Switcher \u2192 Role library manually.",
  composerLibraryUnavailable: "Role library unavailable. Refresh and try again.",
  roleIdExists: "This ID already exists. Choose another ID, or edit the existing role from the library.",
  nav: "Persona Switcher",
  subtitle: "The default persona for new sessions, plus one place for every switchable role.",
  repo: "GitHub",
  issues: "Feedback",
  star: "Leave a Star on the way out \u2014 the author gets an extra chicken leg today. Thanks for the support!",
  versionLabel: "Plugin version",
  countRoles: "Roles",
  tabGeneral: "General",
  tabLibrary: "Role library",
  defaultRole: "Default role",
  defaultRoleHint: "Persona bound to new sessions that do not pick a role. \u201CNo persona\u201D keeps the deployment persona only.",
  defaultNone: "No persona",
  defaultNoneHint: "none \u2014 keep the deployment persona, bind no role",
  toolCard: "Model tooling",
  exposeTool: "Expose the role_probe tool",
  exposeToolHint: "When on, the model can read the bound role, the available roles and the registered commands through the role_probe tool. You can ask the model to report this session\u2019s state.",
  entryLocationTitle: "Entry placement",
  entryLocationHint: "Where the Persona Switcher entry appears. At least one place always stays on, so this page cannot lock itself out.",
  entryLocationBoth: "Both",
  entryLocationSettings: "Settings only",
  entryLocationPlugins: "Plugins page only",
  library: "Role library",
  libraryHint: "Roles live under the server roles-dir; edits apply immediately.",
  libraryWarnings: "Scan warnings",
  loading: "Loading the role library\u2026",
  rolesEmpty: "No roles yet",
  rolesEmptyHint: "Add the first role, then switch it per session with /role.",
  confirmDelete: "Delete?",
  edit: "Edit",
  delete: "Delete",
  add: "Add role",
  addTitle: "Add role",
  editTitle: "Edit role",
  editorHint: "Saving writes the role straight to the server directory; new sessions pick it up.",
  fieldId: "id",
  fieldIdHint: "Lowercase letters, digits and hyphens; fixed once created.",
  fieldName: "Name",
  fieldDescription: "Description",
  fieldPersona: "Persona",
  fieldPersonaHint: "The system prompt injected into new sessions.",
  invalidRole: "Invalid role id",
  invalidPersona: "The persona body cannot be empty \u2014 a role file with no body is ignored.",
  save: "Save",
  cancel: "Cancel",
  saveFailed: "Save failed",
  saving: "Saving\u2026",
  overridden: "Overridden by the deployment",
  composerCard: "Composer",
  composerCardHint: "Controls the persona entry below the conversation composer.",
  composerShown: "Show persona picker in composer",
  composerShownHint: "Turning this off hides the Persona button below the composer. The /role command and the bound persona are unaffected. This device only.",
  mascotAria: "Current role mascot",
  mascotCard: "On-screen mascot",
  mascotCardHint: "Once a role has artwork, the role of the session on screen shows up as a mascot you can drag anywhere.",
  mascotShown: "Show the mascot",
  mascotShownHint: "Turning this off clears the screen at once, and sends no requests at all. This device only.",
  mascotSize: "Size",
  mascotSizeHint: "Scales the artwork without changing its proportions.",
  mascotMotion: "Switch animation",
  mascotMotionHint: 'The card-turn when the role switches. "Always" overrides the system animation setting.',
  mascotMotionSystem: "System",
  mascotMotionAlways: "Always",
  mascotMotionNever: "Never",
  mascotPosition: "Position",
  mascotPositionHint: "The mascot stays where you drop it; it never snaps to an edge.",
  mascotResetPos: "Back to the default spot",
  mascotWhere: "The mascot only appears on a session screen, and only when that session\u2019s role has artwork bound.",
  mascotTag: "Artwork",
  mascotImport: "Import artwork",
  mascotReplace: "Replace",
  mascotClear: "Clear artwork",
  artworkFailed: "The artwork upload failed",
  artworkTooBig: "That image is too large \u2014 please get it under 1 MB",
  artworkTooSmall: "That image is too small \u2014 at least 8\xD78 pixels",
  artworkTooLarge: "That image is too large \u2014 no side may exceed 4096 pixels",
  artworkUnreadable: "That image cannot be read \u2014 use png, jpeg or webp",
  rolePickSearch: "Search roles\u2026",
  rolePickEmpty: "The role library is empty \u2014 add a role on the settings page first.",
  rolePickNoMatch: "No role matches.",
  rolePickNone: "none \xB7 deployment persona",
  rolePickNoneHint: "No role bound",
  rolePickCurrent: "current"
};

		return module.exports;
	},
});
