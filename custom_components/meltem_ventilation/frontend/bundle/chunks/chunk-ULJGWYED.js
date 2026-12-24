// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as d,b as v,e as s,g as c,i as h}from"./chunk-L2NUCJMP.js";import{a as l}from"./chunk-LABZDZA5.js";var r=class extends c{constructor(){super();this._pinned=!1;this._outsideListening=!1;this._onDocPointerDown=t=>{(typeof t.composedPath=="function"?t.composedPath():[]).includes(this)||this._close()};this._onKeyDown=t=>{t.key==="Escape"&&this._open&&(t.stopPropagation(),this._close())};this._onWindowResize=()=>{this._open&&this._syncViewportShift()};this.text="",this.label="",this.position="top",this._open=!1}static{this.styles=[h,d`
      :host {
        display: inline-flex;
        align-items: center;
        position: relative;
        vertical-align: middle;
      }

      :host([data-open]) {
        z-index: 50;
      }

      .mv-tip-btn {
        position: relative;
        appearance: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        box-sizing: border-box;
        min-width: var(--mv-tip-size, 18px);
        height: var(--mv-tip-size, 18px);
        margin: 0;
        padding: 0 2px;
        margin-inline-start: var(--mv-tip-gap, 0px);
        border-radius: var(--mv-radius-pill);
        border: 1px solid var(--mv-border-strong);
        background: var(--mv-surface-subtle);
        color: var(--mv-subtle-muted);
        font-family: inherit;
        font-size: var(--mv-tip-font-size, 12px);
        font-weight: 700;
        line-height: 1;
        cursor: help;
        transform: translateY(var(--mv-tip-offset-y, 0px));
        transition: border-color 0.15s ease, color 0.15s ease, background-color 0.15s ease;
      }

      /* Expand touch/pointer hit area to >= 29x29px (WCAG 2.5.8 >= 24px). */
      .mv-tip-btn::after {
        content: "";
        position: absolute;
        inset: -7px;
      }

      .mv-tip-btn:hover,
      .mv-tip-btn[aria-expanded="true"] {
        border-color: var(--primary-color, #03a9f4);
        color: var(--primary-text-color);
        background: color-mix(in srgb, var(--primary-color, #03a9f4) 12%, transparent);
      }

      .mv-tip-bubble {
        position: absolute;
        left: calc(50% + var(--mv-tip-shift, 0px));
        z-index: 40;
        width: max-content;
        max-width: min(260px, 78vw);
        padding: 8px 10px;
        border-radius: 8px;
        border: 1px solid var(--mv-border-strong);
        background: var(--mv-surface-card);
        color: var(--primary-text-color);
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.22);
        font-size: var(--mv-font-xs);
        font-weight: 400;
        line-height: 1.4;
        text-align: start;
        white-space: normal;
        overflow-wrap: anywhere;
        pointer-events: none;
        display: none;
        opacity: 0;
        transition: opacity 0.14s ease, transform 0.14s ease;
      }

      .mv-tip-bubble.is-top {
        bottom: calc(100% + 7px);
      }

      .mv-tip-bubble.is-top::after,
      .mv-tip-bubble.is-bottom::after {
        content: "";
        position: absolute;
        left: 0;
        right: 0;
        height: 10px;
      }

      .mv-tip-bubble.is-top::after {
        top: 100%;
      }

      .mv-tip-bubble.is-bottom::after {
        bottom: 100%;
      }

      .mv-tip-bubble.is-bottom {
        top: calc(100% + 7px);
      }

      .mv-tip-bubble.is-open {
        display: block;
        opacity: 1;
        pointer-events: auto;
        transform: translateX(-50%) translateY(0);
      }

      @starting-style {
        .mv-tip-bubble.is-open {
          opacity: 0;
        }
        .mv-tip-bubble.is-top.is-open {
          transform: translateX(-50%) translateY(4px);
        }
        .mv-tip-bubble.is-bottom.is-open {
          transform: translateX(-50%) translateY(-4px);
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .mv-tip-bubble,
        .mv-tip-btn {
          transition: none;
        }
      }
    `]}static{this.properties={text:{type:String},label:{type:String},position:{type:String},_open:{state:!0}}}disconnectedCallback(){super.disconnectedCallback(),this._close(),this.removeAttribute("data-open")}willUpdate(t){t.has("text")&&!this.text&&this._open&&this._close()}updated(t){t.has("_open")&&this.toggleAttribute("data-open",this._open),(t.has("_open")||this._open)&&this._syncViewportShift()}_syncViewportShift(){let t=this.shadowRoot?.getElementById("mv-tip-bubble");if(!t)return;let e=this.position==="bottom"?"bottom":"top";if(t.classList.toggle("is-top",e==="top"),t.classList.toggle("is-bottom",e==="bottom"),t.style.setProperty("--mv-tip-shift","0px"),!this._open||typeof window>"u"||!window.innerWidth)return;let i=t.getBoundingClientRect();if(!i||i.width<=0)return;let o=8,a=window.innerWidth,p=window.innerHeight||0;e==="top"&&i.top<o?(t.classList.remove("is-top"),t.classList.add("is-bottom")):e==="bottom"&&p>0&&i.bottom>p-o&&(t.classList.remove("is-bottom"),t.classList.add("is-top"));let n=0;i.right>a-o&&(n=a-o-i.right),i.left+n<o&&(n=o-i.left),n!==0&&t.style.setProperty("--mv-tip-shift",`${Math.round(n)}px`)}_addGlobalListeners(){this._outsideListening||typeof document>"u"||(this._outsideListening=!0,document.addEventListener("pointerdown",this._onDocPointerDown,!0),document.addEventListener("keydown",this._onKeyDown,!0),typeof window<"u"&&window.addEventListener("resize",this._onWindowResize,{passive:!0}))}_removeGlobalListeners(){!this._outsideListening||typeof document>"u"||(this._outsideListening=!1,document.removeEventListener("pointerdown",this._onDocPointerDown,!0),document.removeEventListener("keydown",this._onKeyDown,!0),typeof window<"u"&&window.removeEventListener("resize",this._onWindowResize))}_openTip(){this.text&&(this._open=!0,this._addGlobalListeners())}close(){this._close()}_close(){this._pinned=!1,this._open=!1,this._removeGlobalListeners()}_onMouseEnter(){this._openTip()}_onMouseLeave(t){let e=t.relatedTarget;e&&this.shadowRoot?.contains(e)||this._pinned||this._close()}_onFocus(){this._openTip()}_onBlur(t){if(!this._pinned){this._close();return}let e=t.relatedTarget;e&&!this.contains(e)&&!this.shadowRoot?.contains(e)&&this._close()}_onToggleClick(t){t.stopPropagation(),this._pinned&&this._open?this._close():(this._pinned=!0,this._openTip())}_onTriggerKeyDown(t){t.key==="Enter"||t.key===" "?t.stopPropagation():t.key==="Tab"&&this._open&&this._close()}render(){if(!this.text)return s;let t=this.position==="bottom"?"bottom":"top";return v`
      <button
        type="button"
        class="mv-tip-btn"
        aria-label=${this.label||"Info"}
        aria-expanded=${this._open?"true":"false"}
        aria-describedby=${this._open?"mv-tip-bubble":s}
        @mouseenter=${this._onMouseEnter}
        @mouseleave=${this._onMouseLeave}
        @focus=${this._onFocus}
        @blur=${this._onBlur}
        @keydown=${this._onTriggerKeyDown}
        @click=${this._onToggleClick}
      >
        <slot>?</slot>
      </button>
      <span
        id="mv-tip-bubble"
        class="mv-tip-bubble is-${t} ${this._open?"is-open":""}"
        role="tooltip"
        aria-hidden=${this._open?"false":"true"}
        @mouseenter=${this._onMouseEnter}
        @mouseleave=${this._onMouseLeave}
      >
        ${this.text}
      </span>
    `}};l("mv-tooltip",r);
