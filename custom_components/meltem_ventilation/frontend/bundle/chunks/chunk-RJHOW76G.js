// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{b as _,c as u,f as d,g as b,w as g}from"./chunk-EXCYIKYG.js";import{x as f}from"./chunk-ESRFGHRV.js";var l=8,v=7,w=new Set(["auto","scroll","hidden","clip"]),c=null,m=class extends b{constructor(){super();this._pinned=!1;this._hovered=!1;this._focused=!1;this._popoverShown=!1;this._suppressNextFocusOpen=!1;this._listeningDoc=null;this._listeningWin=null;this._listeningViewport=null;this._listeningShadowRoots=[];this._scrollRafId=null;this._scrollRafWin=null;this._onDocPointerDown=t=>{t.composedPath().includes(this)||this._close()};this._onKeyDown=t=>{if(t.key!=="Escape"||t.defaultPrevented||t.isComposing||t.repeat||t.altKey||t.ctrlKey||t.metaKey||t.shiftKey)return;let e=this._isRich&&this._hasFocusInSlottedContent();if(t.preventDefault(),t.stopPropagation(),this._close(),e){this._suppressNextFocusOpen=!0;try{this.shadowRoot?.querySelector("button.mv-tip-btn")?.focus()}finally{this._suppressNextFocusOpen=!1}}};this._onViewportChange=()=>{this._syncViewportShift()};this._onScroll=()=>{if(!this._open||!this.isConnected||this._scrollRafId!==null)return;let t=this._listeningWin??this.ownerDocument.defaultView;if(!t||typeof t.requestAnimationFrame!="function"){this._flushScrollUpdate();return}this._scrollRafWin=t,this._scrollRafId=t.requestAnimationFrame(()=>{this._scrollRafId=null,this._scrollRafWin=null,this._flushScrollUpdate()})};this.text="",this.label="",this.position="top",this.rich=!1,this._open=!1}static{this.styles=[g,_`
      :host {
        display: inline-flex;
        align-items: center;
        position: relative;
        vertical-align: middle;
      }

      /* Fallback stacking elevation when native Top-Layer Popover API is absent. */
      :host([data-open]) {
        z-index: 50;
      }

      /* Genuine >= 24×24px DOM hitbox (WCAG 2.2 SC 2.5.8) wrapping the visual 18px circle. */
      .mv-tip-btn {
        position: relative;
        appearance: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        box-sizing: border-box;
        min-width: var(--mv-tip-hit-size, 24px);
        height: var(--mv-tip-hit-size, 24px);
        margin: 0;
        padding: 0;
        margin-inline-start: var(--mv-tip-gap, 0px);
        border: none;
        border-radius: var(--mv-radius-pill);
        background: transparent;
        color: var(--mv-subtle-muted);
        font-family: inherit;
        cursor: help;
        touch-action: manipulation;
        transform: translateY(var(--mv-tip-offset-y, 0px));
      }

      .mv-tip-glyph {
        box-sizing: border-box;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: var(--mv-tip-size, 18px);
        height: var(--mv-tip-size, 18px);
        padding: 0 2px;
        border-radius: var(--mv-radius-pill);
        border: 1px solid var(--mv-tip-border, var(--mv-control-border));
        background: var(--mv-tip-bg, var(--mv-surface-tonal));
        color: var(--mv-tip-color, var(--mv-subtle-muted));
        font-size: var(--mv-tip-font-size, 12px);
        font-weight: 700;
        line-height: 1;
        transition:
          border-color var(--mv-dur-normal) var(--mv-ease-standard),
          color var(--mv-dur-normal) var(--mv-ease-standard),
          background-color var(--mv-dur-normal) var(--mv-ease-standard);
      }

      .mv-tip-btn:hover .mv-tip-glyph,
      .mv-tip-btn[aria-expanded="true"] .mv-tip-glyph {
        border-color: var(--mv-primary-accent);
        color: var(--primary-text-color, #212121);
        background: var(--mv-active-fill);
      }

      /* Reset UA [popover] centering/scrolling so fixed coordinates & ::after hover bridge work. */
      .mv-tip-bubble {
        position: fixed;
        inset: auto;
        margin: 0;
        overflow: visible;
        left: calc(var(--mv-tip-x, 0px) + var(--mv-tip-shift, 0px));
        top: var(--mv-tip-y, 0px);
        z-index: 40;
        box-sizing: border-box;
        width: max-content;
        max-width: min(260px, calc(var(--mv-tip-vp-width, 100vw) - 24px));
        padding: 8px 10px;
        border-radius: var(--mv-radius-s);
        border: 1px solid var(--mv-border-overlay);
        background: var(--mv-surface-overlay);
        color: var(--primary-text-color, #212121);
        box-shadow: var(--mv-shadow-popover);
        font-size: var(--mv-font-s);
        font-weight: 400;
        line-height: 1.4;
        text-align: start;
        white-space: normal;
        overflow-wrap: anywhere;
        pointer-events: none;
        display: none;
        opacity: 0;
        transition:
          opacity var(--mv-dur-fast) var(--mv-ease-standard),
          transform var(--mv-dur-fast) var(--mv-ease-standard);
      }

      .mv-tip-bubble.is-rich {
        max-width: min(300px, calc(var(--mv-tip-vp-width, 100vw) - 24px));
        padding: 10px 12px;
      }

      /* Invisible bridge across the 7px gap so hover transfers into the bubble (WCAG 1.4.13). */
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

      @media (forced-colors: active) {
        .mv-tip-glyph {
          border-color: ButtonBorder;
          background: ButtonFace;
          color: ButtonText;
        }

        .mv-tip-btn:hover .mv-tip-glyph,
        .mv-tip-btn[aria-expanded="true"] .mv-tip-glyph {
          forced-color-adjust: none;
          border-color: Highlight;
          background: Highlight;
          color: HighlightText;
          box-shadow: none;
        }

        .mv-tip-bubble {
          border-color: CanvasText;
          background: Canvas;
          color: CanvasText;
          box-shadow: none;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .mv-tip-bubble,
        .mv-tip-glyph {
          transition: none;
        }
      }
    `]}static{this.properties={text:{type:String},label:{type:String},position:{type:String},rich:{type:Boolean},_open:{state:!0}}}get _cleanText(){return typeof this.text=="string"?this.text.trim():""}get _isRich(){return this.rich||this.querySelector('[slot="content"]')!==null}get _hasContent(){return this._isRich||this._cleanText.length>0}get _accessibleLabel(){return(typeof this.label=="string"?this.label.trim():"")||"Info"}connectedCallback(){super.connectedCallback(),this._open&&(this._addGlobalListeners(),this._syncViewportShift())}disconnectedCallback(){super.disconnectedCallback(),this._close(),this.removeAttribute("data-open")}willUpdate(t){(t.has("text")||t.has("rich"))&&!this._hasContent&&this._open&&this._close()}updated(t){(t.has("_open")||this.hasAttribute("data-open")!==this._open)&&this.toggleAttribute("data-open",this._open),(t.has("_open")||this._open)&&this._syncViewportShift()}_isInternalNode(t){let e=t instanceof Node?t:null;for(;e;){if(this.contains(e)||this.shadowRoot?.contains(e))return!0;let o=e.getRootNode();e=o instanceof ShadowRoot?o.host:null}return!1}_parentElementAcrossShadow(t){if(t.parentElement)return t.parentElement;let e=t.getRootNode();return e instanceof ShadowRoot?e.host:null}_isNativePopoverOpen(t){try{return t.matches(":popover-open")}catch{return!1}}_showNativePopover(t){if(typeof t.showPopover=="function"&&!(this._popoverShown||this._isNativePopoverOpen(t)))try{t.showPopover(),this._popoverShown=!0}catch{this._popoverShown=!1}}_hideNativePopover(t){let e=t??this.shadowRoot?.getElementById("mv-tip-bubble"),o=this._popoverShown;if(this._popoverShown=!1,!(!e||typeof e.hidePopover!="function")&&!(!o&&!this._isNativePopoverOpen(e)))try{e.hidePopover()}catch{}}_getAnchorRect(){let t=this.shadowRoot?.querySelector("button.mv-tip-btn");if(t){let e=t.getBoundingClientRect();if(e.width>0||e.height>0)return e}return this.getBoundingClientRect()}_getViewportBounds(t,e){if(!e)return null;let o=e.visualViewport;if(o&&o.width>0)return{left:o.offsetLeft,right:o.offsetLeft+o.width,top:o.offsetTop,bottom:o.offsetTop+o.height,height:o.height};let i=t.documentElement?.clientWidth||e.innerWidth||0;if(i<=0)return null;let n=t.documentElement?.clientHeight||e.innerHeight||0;return{left:0,right:i,top:0,bottom:n,height:n}}_isAnchorOutOfView(t,e,o){if(t.width<=0&&t.height<=0)return!1;if(t.right<=e.left||t.left>=e.right||e.height>0&&(t.bottom<=e.top||t.top>=e.bottom))return!0;let i=this._parentElementAcrossShadow(this);for(;i&&i!==this.ownerDocument.body&&i!==this.ownerDocument.documentElement;){let n=o.getComputedStyle(i),r=w.has(n.overflowX),a=w.has(n.overflowY);if(r||a){let s=i.getBoundingClientRect();if((s.width>0||s.height>0)&&(r&&(t.right<=s.left||t.left>=s.right)||a&&(t.bottom<=s.top||t.top>=s.bottom)))return!0}i=this._parentElementAcrossShadow(i)}return!1}_applyPlacement(t,e){t.classList.toggle("is-top",e==="top"),t.classList.toggle("is-bottom",e==="bottom")}_resolvePlacement(t,e,o,i){let n=o.height>0,r=n?o.top-v-e.height:e.top,a=n?o.bottom+v+e.height:e.bottom;if(t==="top"&&r<i.top+l){let s=i.height<=0||a<=i.bottom-l,h=!n||i.bottom-o.bottom>o.top-i.top;if(s||h)return"bottom"}else if(t==="bottom"&&i.height>0&&a>i.bottom-l){let s=r>=i.top+l,h=!n||o.top-i.top>i.bottom-o.bottom;if(s||h)return"top"}return t}_syncViewportShift(){let t=this.shadowRoot?.getElementById("mv-tip-bubble");if(!t)return;let e=this.position==="bottom"?"bottom":"top";if(t.style.setProperty("--mv-tip-shift","0px"),!this._open||!this.isConnected){this._hideNativePopover(t),this._applyPlacement(t,e);return}let o=this.ownerDocument,i=o.defaultView,n=this._getViewportBounds(o,i);if(!n||!i){this._showNativePopover(t),this._applyPlacement(t,e);return}t.style.setProperty("--mv-tip-vp-width",`${Math.floor(n.right-n.left)}px`),this._showNativePopover(t);let r=this._getAnchorRect(),a=r.width>0||r.height>0;a&&t.style.setProperty("--mv-tip-x",`${r.left+r.width/2}px`);let s=t.getBoundingClientRect();if(s.width<=0||s.height<=0){this._applyPlacement(t,e);return}let h=this._resolvePlacement(e,s,r,n);if(this._applyPlacement(t,h),a){let x=h==="top"?r.top-v-s.height:r.bottom+v;t.style.setProperty("--mv-tip-y",`${x}px`)}let y=i.getComputedStyle(this).direction==="rtl",p=0;y?(s.left<n.left+l&&(p=Math.ceil(n.left+l-s.left)),s.right+p>n.right-l&&(p=Math.floor(n.right-l-s.right))):(s.right>n.right-l&&(p=Math.floor(n.right-l-s.right)),s.left+p<n.left+l&&(p=Math.ceil(n.left+l-s.left))),p!==0&&t.style.setProperty("--mv-tip-shift",`${p}px`)}_hasFocusInSlottedContent(){let t=this.getRootNode(),e=t instanceof ShadowRoot?t.activeElement:this.ownerDocument.activeElement;return e!==null&&e!==this&&this.contains(e)}_collectAncestorShadowRoots(){let t=[],e=this;for(;;){let o=e.getRootNode();if(!(o instanceof ShadowRoot))break;t.push(o),e=o.host}return t}_cancelScrollRaf(){this._scrollRafId!==null&&(this._scrollRafWin?.cancelAnimationFrame?.(this._scrollRafId),this._scrollRafId=null,this._scrollRafWin=null)}_flushScrollUpdate(){if(!this._open||!this.isConnected)return;let t=this.ownerDocument,e=t.defaultView,o=this._getViewportBounds(t,e);if(o&&e&&this._isAnchorOutOfView(this._getAnchorRect(),o,e)){this._close();return}this._syncViewportShift()}_addGlobalListeners(){if(!this.isConnected)return;let t=this.ownerDocument,e=t.defaultView,o=e?.visualViewport??null;if(!(this._listeningDoc===t&&this._listeningWin===e&&this._listeningViewport===o)){this._removeGlobalListeners(),t.addEventListener("pointerdown",this._onDocPointerDown,!0),t.addEventListener("keydown",this._onKeyDown,!0),t.addEventListener("scroll",this._onScroll,{capture:!0,passive:!0}),this._listeningDoc=t;for(let i of this._collectAncestorShadowRoots())i.addEventListener("scroll",this._onScroll,{capture:!0,passive:!0}),this._listeningShadowRoots.push(i);e&&(e.addEventListener("resize",this._onViewportChange,{passive:!0}),this._listeningWin=e),o&&(o.addEventListener("resize",this._onViewportChange,{passive:!0}),o.addEventListener("scroll",this._onScroll,{passive:!0}),this._listeningViewport=o)}}_removeGlobalListeners(){this._cancelScrollRaf(),this._listeningDoc&&(this._listeningDoc.removeEventListener("pointerdown",this._onDocPointerDown,!0),this._listeningDoc.removeEventListener("keydown",this._onKeyDown,!0),this._listeningDoc.removeEventListener("scroll",this._onScroll,!0),this._listeningDoc=null);for(let t of this._listeningShadowRoots)t.removeEventListener("scroll",this._onScroll,!0);this._listeningShadowRoots=[],this._listeningWin&&(this._listeningWin.removeEventListener("resize",this._onViewportChange),this._listeningWin=null),this._listeningViewport&&(this._listeningViewport.removeEventListener("resize",this._onViewportChange),this._listeningViewport.removeEventListener("scroll",this._onScroll),this._listeningViewport=null)}_openTip(){this._hasContent&&(c&&c!==this&&c.close(),c=this,this._open=!0,this._addGlobalListeners())}close(){this._close()}_close(){c===this&&(c=null),this._pinned=!1,this._hovered=!1,this._focused=!1,this._open=!1,this._hideNativePopover(),this._removeGlobalListeners()}_onMouseEnter(){this._hovered=!0,this._openTip()}_onMouseLeave(t){this._isInternalNode(t.relatedTarget)||(this._hovered=!1,!this._pinned&&!this._focused&&this._close())}_onFocus(){this._suppressNextFocusOpen||(this._focused=!0,this._openTip())}_onBlur(t){if(!this._isInternalNode(t.relatedTarget)){if(this._focused=!1,!this._pinned){this._hovered||this._close();return}t.relatedTarget&&this._close()}}_onToggleClick(t){t.stopPropagation(),this._pinned&&this._open?this._close():(this._pinned=!0,this._openTip())}_onTriggerKeyDown(t){t.isComposing||t.altKey||t.ctrlKey||t.metaKey||(t.key==="Enter"||t.key===" "?t.stopPropagation():t.key==="Tab"&&this._open&&!this._isRich&&this._close())}_onBubbleClick(t){t.stopPropagation()}render(){if(!this._hasContent)return d;let t=this._isRich,e=this._cleanText,o=this.position==="bottom"?"bottom":"top";return u`
      <button
        type="button"
        class="mv-tip-btn"
        aria-label=${this._accessibleLabel}
        aria-expanded=${this._open?"true":"false"}
        aria-controls=${t?"mv-tip-bubble":d}
        aria-describedby=${t?d:"mv-tip-bubble"}
        @mouseenter=${this._onMouseEnter}
        @mouseleave=${this._onMouseLeave}
        @focus=${this._onFocus}
        @blur=${this._onBlur}
        @keydown=${this._onTriggerKeyDown}
        @click=${this._onToggleClick}
      >
        <span class="mv-tip-glyph"><slot>?</slot></span>
      </button>
      <div
        id="mv-tip-bubble"
        popover="manual"
        class="mv-tip-bubble is-${o} ${t?"is-rich":""} ${this._open?"is-open":""}"
        role=${t?"region":"tooltip"}
        aria-label=${t?this._accessibleLabel:d}
        @mouseenter=${this._onMouseEnter}
        @mouseleave=${this._onMouseLeave}
        @focusout=${this._onBlur}
        @click=${this._onBubbleClick}
      >
        ${t?u`<slot name="content">${e}</slot>`:e}
      </div>
    `}};f("mv-tooltip",m);
