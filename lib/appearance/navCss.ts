// Where the app's menu sits and how it behaves (Appearance > Menu), as plain CSS on the attributes of <html>. Because it is CSS, the right
// layout is there on the first paint; nothing waits for React. Everything here is for wide screens: a phone always has the
// top strip and the drawer.
//
//   .app-shell            the row that holds the menu and the page; `in-notes` in the Notebook, `no-nav` in a live interview
//     .app-nav            the side menu: keeps its place in the row
//       .nav-panel        what you see; in the icon strip it can widen over the page without moving it
//     .app-top            the top bar
//   --nav-w, --nav-gap    the side menu's width, and the space around it when it floats
//   --nav-top             what the top bar covers, for anything that sticks to the top or fills the height of the window
//   --nav-right           what a menu on the right covers, for anything pinned to the right edge
import { ATTRIBUTE, type Appearance } from "./appearance";

/** The width under which the Notebook always gets the icon strip: a full menu, the notes and the contents list leave no room for the note. */
export const NOTES_ROOM = 1440;

const on = <K extends keyof Appearance>(key: K, value: Appearance[K]) => `[data-${ATTRIBUTE[key]}="${value}"]`;

const STRIP = "4.5rem";
const OPEN = "16rem";

/** The side menu as a strip of icons. `shell` selects the .app-shell it applies to. Rows keep their exact height and place, so opening never moves them. */
function strip(shell: string): string {
  const open = `${shell} .app-nav:is(html${on("navOpen", "hover")} *):is(:hover,:has(:focus-visible),:has(details[open]))`;
  return [
    `${shell}{--nav-w:${STRIP}}`,
    `${shell} .nav-label{opacity:0}`,
    `${shell} .nav-brand{padding-inline:0}`,
    `${shell} .nav-scroll{scrollbar-width:none}`,
    `${shell} .nav-group:not(.nav-group-first)::before{opacity:1}`,
    // the footer row stands up: one icon under the other, each with its words beside it
    `${shell} .nav-foot{display:grid;grid-template-columns:2.5rem minmax(0,1fr);align-items:center;justify-items:center;gap:.125rem 0;padding-inline:0}`,
    `${shell} .nav-foot>*{grid-column:1}`,
    `${shell} .nav-foot>.nav-label{grid-column:2;justify-self:start;max-width:100%;padding-left:.5rem}`,
    `${shell} .nav-foot>:is(.nav-dot,.nav-sync,.nav-sync-text){grid-row:1}`,
    `${shell} .nav-foot>:is(.nav-theme,.nav-theme-text){grid-row:2;display:block}`,
    `${shell} .nav-dot{z-index:1;align-self:start;justify-self:end;margin:.375rem .375rem 0 0;pointer-events:none}`,
    `${shell} .theme-pop{left:0;right:auto}`,
    `html${on("nav", "right")} .app-shell .app-nav .theme-pop{left:auto;right:0}`,
    // with names only, the strip never opens, so the button that brings the menu back stands on its own at the bottom
    `${shell} .app-nav:is(html${on("navOpen", "names")} *) .nav-toggle{display:none}`,
    `${shell} .app-nav:is(html${on("navOpen", "names")} *) .nav-expand{display:inline-flex;grid-row:3}`,
    `@media (hover:hover){`,
    `${open} .nav-panel{width:${OPEN};background-color:rgb(var(--c-slate-950));box-shadow:0 24px 60px -20px rgb(0 0 0/.55)}`,
    `${open} :is(.nav-panel,.nav-label){transition-delay:.07s}`,
    `${open} .nav-label{opacity:1}`,
    `${open} .nav-group:not(.nav-group-first)::before{opacity:0}`,
    `}`,
  ].join("\n");
}

/** The room the top bar needs inside its padding, in rem so it follows the text size: under TOP_NAMES the names do not fit and it shows icons; from TOP_BOTH there is room for both. */
const TOP_NAMES = "82.99rem";
const TOP_BOTH = "101rem";

const TOP = `html${on("nav", "top")}`;
const RIGHT = `html${on("nav", "right")}`;
const FLOAT = `html${on("navStyle", "floating")}`;
const ICONS = `html${on("navSize", "icons")}`;
const WIDE = `html${on("navSize", "wide")}`;

const side = `
html .app-shell{--nav-w:${OPEN};--nav-gap:0px}
html .app-nav{position:sticky;inset:auto;top:0;z-index:40;flex:none;width:calc(var(--nav-w) + var(--nav-gap));height:100vh;transform:none;transition:none}
html .nav-panel{position:absolute;top:var(--nav-gap);bottom:var(--nav-gap);left:var(--nav-gap);width:var(--nav-w);height:auto;transition:width 0s}
html .nav-group{position:relative}
html .nav-group::before{content:"";position:absolute;left:0;right:0;top:50%;border-top:1px solid rgb(var(--c-white)/.1);opacity:0}
html .app-nav a:focus-visible{outline-offset:-2px}
${WIDE} .app-shell{--nav-w:19rem}
html${on("navGroups", "hidden")} .nav-group{display:none}
${FLOAT} .app-shell{--nav-gap:.75rem}
${FLOAT} .nav-panel{border-width:1px;border-radius:calc(1rem*var(--radius-k,1));box-shadow:var(--shadow-card)}
${RIGHT} .app-shell{flex-direction:row-reverse}
${RIGHT} .app-shell:not(.no-nav){--nav-right:calc(var(--nav-w) + var(--nav-gap))}
${RIGHT} .nav-panel{left:auto;right:var(--nav-gap)}
${RIGHT}${on("navStyle", "attached")} .nav-panel{border-width:0 0 0 1px}
html${on("navMotion", "smooth")}[data-motion="full"] .app-nav{transition:width .24s var(--ease-out)}
html${on("navMotion", "smooth")}[data-motion="full"] .nav-panel{transition:width .24s var(--ease-out),box-shadow .24s}
html${on("navMotion", "smooth")}[data-motion="full"] .nav-label{transition:opacity .18s}
`.trim();

const top = `
html .app-top{display:none}
${TOP} .app-nav{display:none}
${TOP} .app-top{display:flex}
${TOP} .app-shell{flex-direction:column}
${TOP} .app-shell>.app-main{flex:none}
${TOP} .app-shell:not(.no-nav){--nav-top:3.5rem}
${TOP}{scroll-padding-top:3.5rem}
${TOP}${on("navStyle", "floating")} .app-shell:not(.no-nav){--nav-top:4.25rem}
${TOP}${on("navStyle", "floating")} .app-top{top:.75rem;margin:.75rem .75rem 0;border-width:1px;border-radius:calc(1rem*var(--radius-k,1));box-shadow:var(--shadow-card)}
${TOP}${on("navStyle", "floating")} .app-top::before{content:"";position:absolute;bottom:100%;left:-.75rem;right:-.75rem;height:.8125rem;background:rgb(var(--c-bg)/.94)}
html .app-top .theme-pop{bottom:auto;top:100%;margin:.375rem 0 0}
html .app-top .top-icon{display:none}
html${on("navGroups", "hidden")} .top-rule{border-color:transparent}
${ICONS} .top-icon{display:block}
${ICONS} .top-name{display:none}
html .app-top{container-type:inline-size}
@container (min-width:${TOP_BOTH}){${WIDE} .app-top .top-icon{display:block}}
@container (max-width:${TOP_NAMES}){html .app-top .top-icon{display:block}html .app-top .top-name{display:none}}
html .no-nav>:is(.app-nav,.app-top){display:none}
`.trim();

const narrowNotes = "html .app-shell.in-notes";

export const NAV_CSS = `@media (min-width:1024px){
${side}
${strip(`${ICONS} .app-shell`)}
${strip(`html${on("navNotes", "icons")} .app-shell.in-notes`)}
${top}
}
@media (min-width:1024px) and (max-width:${NOTES_ROOM - 1}px){
${strip(narrowNotes)}
${narrowNotes} :is(.nav-toggle,.nav-expand){display:none !important}
}`;
