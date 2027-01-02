// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{b as C,c as d,f as l,g as M,p as S,q as f,w as E}from"./chunk-W6QFGIZO.js";import{D as P,g as T}from"./chunk-25MXKWEI.js";var z=750,B=2,A=new Set(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","PageUp","PageDown","Home","End"]),x=class extends M{constructor(){super();this._keyboardStepping=!1;this._kbCommitTimer=null;this._pendingKeyboardValue=null;this._pointerEndTimer=null;this._nativeSuppressTimer=null;this._suppressNativeEvents=!1;this._activePointerId=null;this._capturedPointerId=null;this._pointerInput=null;this._pointerWindow=null;this._pointerMode="none";this._pointerStartX=0;this._pointerStartY=0;this._pointerStartValue=0;this._pointerTappedValue=0;this._pointerSawDifferentValue=!1;this._onWindowPointerMove=t=>{if(!(this._activePointerId!==null&&t.pointerId!==this._activePointerId)&&!(this.disabled||!Number.isFinite(t.clientX))){if(this._pointerMode==="touch-pending"){let e=Math.abs(t.clientX-this._pointerStartX),i=Math.abs((Number.isFinite(t.clientY)?t.clientY:0)-this._pointerStartY);if(i>8&&i>e){this._detachPointerListeners();return}if(e>=6&&e>=i){this._pointerMode="custom";let n=this._pointerInput;if(n&&typeof t.pointerId=="number"&&typeof n.setPointerCapture=="function")try{n.setPointerCapture(t.pointerId),this._capturedPointerId=t.pointerId}catch{this._capturedPointerId=null}this._setPointerPreview(this._valueFromClientX(t.clientX))}return}this._pointerMode==="custom"&&this._setPointerPreview(this._valueFromClientX(t.clientX))}};this._onWindowPointerUp=t=>{if(this._activePointerId!==null&&t.pointerId!==this._activePointerId)return;let e=this._pointerMode,i=this._pointerStartValue,n=this._pointerTappedValue,a=this._pointerSawDifferentValue,s=this._draft,r=this._pointerInput;if(this._detachPointerListeners(),e==="touch-pending"){let o=Number.isFinite(t.clientX)?this._valueFromClientX(t.clientX):n;this._armNativeSuppress(),r&&(r.value=String(o)),(o!==i||this.autoModulated)&&this._emitCommit(o);return}if(e==="custom"){let o=s??n;this._armNativeSuppress(),o!==i||this.autoModulated?this._emitCommit(o):a?this._cancelDraft():this._draft=null;return}this._draft!==null&&(this._clearPointerEndTimer(),this._pointerEndTimer=f(setTimeout(()=>{this._pointerEndTimer=null,this._draft!==null&&this._kbCommitTimer===null&&this._cancelDraft()},0)))};this._onWindowPointerCancel=t=>{this._activePointerId!==null&&t.pointerId!==this._activePointerId||this._onPointerCancel()};this.value=0,this.measured=null,this.measuredText="",this.min=0,this.max=100,this.softMax=null,this.step=1,this.tone="balanced",this.disabled=!1,this.invalid=!1,this.pending=!1,this.paused=!1,this.autoModulated=!1,this.overrideHint="",this.label="Airflow",this.description="",this.unitLabel="m\xB3/h",this.language="",this.showTicks=!1,this._draft=null}static{this.styles=[E,C`
      :host {
        display: block;
        width: 100%;
      }

      .mv-slider-wrap {
        position: relative;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .mv-track-outer {
        position: relative;
      }

      .mv-drag-bubble {
        position: absolute;
        bottom: calc(100% + 6px);
        z-index: 30;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 4px 9px;
        border-radius: var(--mv-radius-s);
        border: 1px solid var(--mv-control-border);
        background: var(--mv-surface-card);
        color: var(--primary-text-color, #212121);
        box-shadow: var(--mv-shadow-popover);
        font-size: var(--mv-font-s);
        font-weight: 700;
        line-height: 1.2;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        pointer-events: none;
        transform: translateX(calc(-1 * var(--mv-bubble-pct, 50%)));
      }

      :host(:dir(rtl)) .mv-drag-bubble {
        transform: translateX(var(--mv-bubble-pct, 50%));
      }

      .mv-drag-bubble-hint {
        font-weight: 600;
        color: var(--mv-primary-ink);
      }

      .mv-track-shell {
        box-sizing: border-box;
        position: relative;
        height: var(--mv-slider-height, 40px);
        border-radius: var(--mv-track-radius, var(--mv-radius-m));
        background: var(--mv-surface-recessed);
        border: none;
        overflow: hidden;
        --mv-hatch-angle: -45deg;
        --mv-slider-fill: var(--mv-slider-fill-balanced);
      }

      :host(:dir(rtl)) .mv-track-shell {
        --mv-hatch-angle: 45deg;
      }

      .mv-track-shell.tone-supply {
        --mv-slider-fill: var(--mv-slider-fill-supply);
      }

      .mv-track-shell.tone-extract {
        --mv-slider-fill: var(--mv-slider-fill-extract);
      }

      .mv-track-shell.tone-intensive {
        --mv-slider-fill: var(--mv-slider-fill-intensive);
      }

      .mv-track-shell.is-disabled {
        opacity: 0.55;
      }

      .mv-track-shell:has(.mv-range-input:focus-visible) {
        outline: var(--mv-focus-ring);
        outline-offset: 2px;
      }

      /* Solid Material 3 fill with 16px floor when value > min so the 4px inset pill never spills out. */
      .mv-fill {
        box-sizing: border-box;
        position: absolute;
        inset-block: 0;
        inset-inline-start: 0;
        width: max(16px, calc(var(--mv-fill-frac, 0) * 100%));
        border-radius: inherit;
        background-color: var(--mv-slider-fill);
        pointer-events: none;
        transition: width 0.08s ease;
      }

      .mv-fill.is-at-min {
        width: 0;
        min-width: 0;
      }

      .mv-fill.is-at-max {
        width: 100%;
      }

      .mv-track-shell.is-dragging .mv-fill {
        transition: none;
      }

      /* Unmistakable diagonal hatching over solid fill for sensor-controlled auto modes. */
      .mv-track-shell.is-auto .mv-fill {
        background-image: repeating-linear-gradient(
          var(--mv-hatch-angle),
          transparent 0 6px,
          rgba(255, 255, 255, 0.28) 6px 11px
        );
      }

      /* Slim 4px vertical pill inset 6px inside the trailing edge of the active fill. */
      .mv-handle {
        box-sizing: border-box;
        position: absolute;
        top: 50%;
        inset-inline-start: max(6px, calc(var(--mv-fill-frac, 0) * 100% - 10px));
        width: 4px;
        height: 18px;
        border-radius: var(--mv-radius-pill);
        background: #ffffff;
        box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.22);
        transform: translateY(-50%);
        pointer-events: none;
        z-index: 2;
        transition:
          inset-inline-start 0.08s ease,
          height var(--mv-dur-fast) var(--mv-ease-standard),
          background-color var(--mv-dur-fast) var(--mv-ease-standard);
      }

      .mv-handle.is-at-min {
        inset-inline-start: 6px;
        background: var(--mv-subtle-muted);
        box-shadow: none;
      }

      .mv-track-shell.is-dragging .mv-handle {
        height: 22px;
        transition: height var(--mv-dur-fast) var(--mv-ease-standard);
      }

      .mv-soft-limit-zone {
        position: absolute;
        inset-block: 0;
        inset-inline-end: 0;
        background: repeating-linear-gradient(
          var(--mv-hatch-angle),
          color-mix(in srgb, var(--warning-color, #ffa600) 20%, transparent) 0 4px,
          transparent 4px 8px
        );
        border-inline-start: 1.5px dashed var(--mv-warn-accent);
        pointer-events: none;
        z-index: 1;
      }

      .mv-track-shell.is-pending .mv-fill {
        animation: mv-slider-pending 1.2s ease-in-out infinite;
      }

      .mv-track-shell.is-pending.is-paused .mv-fill {
        animation-play-state: paused;
      }

      @keyframes mv-slider-pending {
        0%,
        100% {
          opacity: 0.65;
        }
        50% {
          opacity: 1;
        }
      }

      /* Contrasting halo ensures >= 4.5:1 visibility over both solid Material 3 fill and recessed track. */
      .mv-measured-marker {
        box-sizing: border-box;
        position: absolute;
        top: 50%;
        width: 10px;
        height: 10px;
        border-radius: 50%;
        transform: translate(-50%, -50%);
        background: var(--primary-text-color, #212121);
        border: 2px solid var(--mv-surface-card);
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
        pointer-events: none;
        z-index: 2;
        transition: inset-inline-start var(--mv-dur-slow) var(--mv-ease-standard);
      }

      :host(:dir(rtl)) .mv-measured-marker {
        transform: translate(50%, -50%);
      }

      .mv-range-input {
        box-sizing: border-box;
        display: block;
        position: relative;
        z-index: 3;
        appearance: none;
        -webkit-appearance: none;
        width: 100%;
        height: 100%;
        margin: 0;
        padding: 0;
        background: transparent;
        touch-action: pan-y;
        cursor: pointer;
      }

      .mv-range-input:focus-visible {
        outline: none;
      }

      .mv-range-input:disabled {
        cursor: not-allowed;
      }

      .mv-range-input::-moz-range-track {
        background: transparent;
        border: none;
      }

      /* Keep native thumb transparent while preserving native pointer/touch/keyboard/SR interaction. */
      .mv-range-input::-webkit-slider-thumb {
        box-sizing: border-box;
        appearance: none;
        -webkit-appearance: none;
        width: 16px;
        height: 100%;
        border: 0;
        background: transparent;
        box-shadow: none;
      }

      .mv-range-input::-moz-range-thumb {
        box-sizing: border-box;
        width: 16px;
        height: 100%;
        border: 0;
        background: transparent;
        box-shadow: none;
      }

      .mv-ticks {
        position: relative;
        height: 24px;
        user-select: none;
      }

      .mv-tick {
        appearance: none;
        box-sizing: border-box;
        position: absolute;
        top: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 24px;
        min-height: 24px;
        margin: 0;
        padding: 2px 4px;
        border: none;
        border-radius: var(--mv-radius-s);
        background: transparent;
        color: var(--mv-subtle-muted);
        font-family: inherit;
        font-size: var(--mv-font-s);
        font-weight: 500;
        line-height: 1.2;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        cursor: pointer;
        transform: translateX(-50%);
        transition:
          color var(--mv-dur-normal) var(--mv-ease-standard),
          background-color var(--mv-dur-normal) var(--mv-ease-standard);
      }

      .mv-tick:hover:not(:disabled) {
        color: var(--mv-primary-ink);
        background: var(--mv-state-hover);
      }

      .mv-tick.is-current {
        color: var(--primary-text-color, #212121);
        font-weight: 700;
      }

      .mv-tick:disabled {
        cursor: default;
        opacity: 0.7;
      }

      .mv-tick.is-start {
        justify-content: flex-start;
        padding-inline-start: 0;
        transform: translateX(0);
      }

      .mv-tick.is-end {
        justify-content: flex-end;
        padding-inline-end: 0;
        transform: translateX(-100%);
      }

      :host(:dir(rtl)) .mv-tick {
        transform: translateX(50%);
      }

      :host(:dir(rtl)) .mv-tick.is-start {
        transform: translateX(0);
      }

      :host(:dir(rtl)) .mv-tick.is-end {
        transform: translateX(100%);
      }

      @media (pointer: coarse) {
        .mv-track-shell {
          height: max(40px, var(--mv-slider-height, 40px));
        }
      }

      @media (forced-colors: active) {
        .mv-track-shell {
          border: 1px solid ButtonBorder;
          background: Canvas;
        }

        .mv-fill {
          forced-color-adjust: none;
          background-color: Highlight;
          background-image: none;
        }

        .mv-track-shell.is-auto .mv-fill {
          forced-color-adjust: none;
          background-color: Highlight;
          background-image: repeating-linear-gradient(
            var(--mv-hatch-angle),
            transparent 0 6px,
            HighlightText 6px 9px
          );
          border-block: 2px dashed HighlightText;
        }

        .mv-handle {
          forced-color-adjust: none;
          background: HighlightText;
          outline: 1px solid Highlight;
          box-shadow: none;
        }

        .mv-handle.is-at-min {
          background: CanvasText;
          outline: none;
        }

        .mv-drag-bubble {
          border-color: ButtonBorder;
          background: Canvas;
          color: CanvasText;
          box-shadow: none;
        }

        .mv-measured-marker {
          background: CanvasText;
          border-color: Canvas;
          box-shadow: none;
        }

        .mv-soft-limit-zone {
          border-inline-start: 2px dashed CanvasText;
          background: Canvas;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .mv-fill,
        .mv-track-shell.is-pending .mv-fill,
        .mv-handle,
        .mv-track-shell.is-dragging .mv-handle,
        .mv-measured-marker,
        .mv-tick {
          transition: none;
          animation: none;
        }
      }
    `]}static{this.properties={value:{type:Number},measured:{type:Number},measuredText:{type:String},min:{type:Number},max:{type:Number},softMax:{type:Number},step:{type:Number},tone:{type:String},disabled:{type:Boolean},invalid:{type:Boolean},pending:{type:Boolean},paused:{type:Boolean},autoModulated:{type:Boolean},overrideHint:{type:String},label:{type:String},description:{type:String},unitLabel:{type:String},language:{type:String},showTicks:{type:Boolean},_draft:{state:!0}}}disconnectedCallback(){super.disconnectedCallback(),this._cancelKeyboardCommit(),this._cleanupPointerTracking(),this._draft=null}willUpdate(t){t.has("disabled")&&this.disabled&&(this._cancelKeyboardCommit(),this._cleanupPointerTracking(),this._draft=null)}_getWindow(){return this.ownerDocument?.defaultView??(typeof window<"u"?window:null)}_cancelKeyboardCommit(){this._keyboardStepping=!1,this._pendingKeyboardValue=null,this._kbCommitTimer!==null&&(clearTimeout(this._kbCommitTimer),this._kbCommitTimer=null)}_clearPointerEndTimer(){this._pointerEndTimer!==null&&(clearTimeout(this._pointerEndTimer),this._pointerEndTimer=null)}_clearNativeSuppressTimer(){this._nativeSuppressTimer!==null&&(clearTimeout(this._nativeSuppressTimer),this._nativeSuppressTimer=null),this._suppressNativeEvents=!1}_armNativeSuppress(){this._clearNativeSuppressTimer(),this._suppressNativeEvents=!0,this._nativeSuppressTimer=f(setTimeout(()=>{this._nativeSuppressTimer=null,this._suppressNativeEvents=!1},0))}_releasePointerCapture(){let t=this._pointerInput,e=this._capturedPointerId;if(this._capturedPointerId=null,t&&e!==null&&typeof t.releasePointerCapture=="function")try{(typeof t.hasPointerCapture!="function"||t.hasPointerCapture(e))&&t.releasePointerCapture(e)}catch{}}_detachPointerListeners(){this._releasePointerCapture();let t=this._pointerWindow;t&&(t.removeEventListener("pointermove",this._onWindowPointerMove),t.removeEventListener("pointerup",this._onWindowPointerUp),t.removeEventListener("pointercancel",this._onWindowPointerCancel),this._pointerWindow=null),this._activePointerId=null,this._pointerInput=null,this._pointerMode="none",this._pointerSawDifferentValue=!1}_cleanupPointerTracking(){this._detachPointerListeners(),this._clearPointerEndTimer(),this._clearNativeSuppressTimer()}_cancelDraft(){let t=this._draft!==null||this._pendingKeyboardValue!==null;this._cancelKeyboardCommit(),this._cleanupPointerTracking(),t&&(this._draft=null,this.requestUpdate(),this.dispatchEvent(new CustomEvent("airflow-cancel",{bubbles:!0,composed:!0})))}_emitCommit(t){this._draft=null;let e=new CustomEvent("airflow-commit",{detail:{value:t},bubbles:!0,composed:!0,cancelable:!0});this.dispatchEvent(e)?this.value=t:this.requestUpdate()}_flushKeyboardCommit(){let t=this._pendingKeyboardValue;this._cancelKeyboardCommit(),t!==null&&!this.disabled&&this._emitCommit(this._clamp(t))}_setPointerPreview(t){t!==this._pointerStartValue&&(this._pointerSawDifferentValue=!0),this._pointerInput&&(this._pointerInput.value=String(t)),this._draft!==t&&(this._draft=t,this.dispatchEvent(new CustomEvent("airflow-preview",{detail:{value:t},bubbles:!0,composed:!0})))}_valueFromClientX(t,e){let i=e??this.shadowRoot?.querySelector(".mv-track-shell")?.getBoundingClientRect(),{lo:n,hi:a}=this._bounds();if(!i||i.width<=0||!Number.isFinite(t))return this._clamp(this.value);let s=this._getWindow(),o=(s?s.getComputedStyle(this).direction==="rtl":!1)?(i.right-t)/i.width:(t-i.left)/i.width,u=Math.min(1,Math.max(0,o));return this._snapToStep(n+u*(a-n))}_onKeyDown(t){if(this.disabled||t.isComposing)return;let e=!t.altKey&&!t.ctrlKey&&!t.metaKey&&!t.shiftKey;if(t.key==="Escape"&&!t.defaultPrevented&&e){this._draft!==null||this._kbCommitTimer!==null?(t.preventDefault(),t.stopPropagation(),this._cancelDraft()):this._keyboardStepping=!1;return}if(t.key==="Enter"&&e&&this._kbCommitTimer!==null){this._flushKeyboardCommit();return}A.has(t.key)&&!t.altKey&&!t.ctrlKey&&!t.metaKey&&(this._clearPointerEndTimer(),this._keyboardStepping=!0)}_onPointerDown(t){if(this.disabled||t.pointerType==="mouse"&&t.button!==0||t.pointerType==="touch"&&t.isPrimary===!1||this._pointerWindow!==null)return;this._cancelKeyboardCommit(),this._clearPointerEndTimer(),this._clearNativeSuppressTimer(),this._activePointerId=typeof t.pointerId=="number"?t.pointerId:null;let e=this._getWindow();if(!e)return;let i=t.currentTarget instanceof HTMLInputElement?t.currentTarget:null,a=this.shadowRoot?.querySelector(".mv-track-shell")?.getBoundingClientRect(),r=(t.pointerType==="mouse"||t.pointerType==="touch"||t.pointerType==="pen")&&!!(a&&a.width>0)&&typeof t.clientX=="number"&&Number.isFinite(t.clientX);if(this._pointerWindow=e,this._pointerInput=i,!r||!a){this._pointerMode="native",e.addEventListener("pointerup",this._onWindowPointerUp),e.addEventListener("pointercancel",this._onWindowPointerCancel);return}if(this._pointerStartX=t.clientX,this._pointerStartY=Number.isFinite(t.clientY)?t.clientY:0,this._pointerStartValue=this._clamp(this.value),this._pointerTappedValue=this._valueFromClientX(t.clientX,a),this._pointerSawDifferentValue=!1,e.addEventListener("pointermove",this._onWindowPointerMove),e.addEventListener("pointerup",this._onWindowPointerUp),e.addEventListener("pointercancel",this._onWindowPointerCancel),t.pointerType==="touch"){this._pointerMode="touch-pending";return}if(this._pointerMode="custom",t.preventDefault(),i?.focus?.({preventScroll:!0}),i&&typeof t.pointerId=="number"&&typeof i.setPointerCapture=="function")try{i.setPointerCapture(t.pointerId),this._capturedPointerId=t.pointerId}catch{this._capturedPointerId=null}this._setPointerPreview(this._pointerTappedValue)}_onPointerCancel(){this._cancelDraft()}_onBlur(t){t.relatedTarget instanceof Node&&this.shadowRoot?.contains(t.relatedTarget)||(this._kbCommitTimer!==null?this._flushKeyboardCommit():this._keyboardStepping=!1)}_bounds(){let t=Number.isFinite(this.min)?this.min:0,e=Number.isFinite(this.max)&&this.max>t?this.max:Math.max(t+1,100);return{lo:t,hi:e}}_stepValue(){return Number.isFinite(this.step)&&this.step>0?this.step:1}_stepDecimals(t){if(Number.isInteger(t))return 0;let e=t.toString();if(e.includes("e-")){let n=Number.parseInt(e.split("e-")[1]??"0",10);return Number.isFinite(n)?Math.min(6,Math.max(0,n)):0}let i=e.indexOf(".");return i===-1?0:Math.min(6,e.length-i-1)}_clamp(t){let{lo:e,hi:i}=this._bounds(),n=Number.isFinite(t)?t:e,a=this._stepValue(),s=this._stepDecimals(a),r=s>0?Number(n.toFixed(s)):Math.round(n);return Math.min(i,Math.max(e,r))}_snapToStep(t){let{lo:e,hi:i}=this._bounds(),n=this._stepValue(),a=Math.min(i,Math.max(e,Number.isFinite(t)?t:e)),s=e+Math.round((a-e)/n)*n,r=this._stepDecimals(n),o=r>0?Number(s.toFixed(r)):Math.round(s);return Math.min(i,Math.max(e,o))}_parseInputValue(t){let e=t.value.trim()===""?Number.NaN:Number(t.value);return this._clamp(e)}_percentOf(t){let{lo:e,hi:i}=this._bounds();return(this._clamp(t)-e)/(i-e)*100}_onInput(t){if(this.disabled||this._suppressNativeEvents||this._pointerMode==="custom")return;let e=t.target,i=this._parseInputValue(e);this._draft!==i&&(this._draft=i,this.dispatchEvent(new CustomEvent("airflow-preview",{detail:{value:i},bubbles:!0,composed:!0})))}_onChange(t){if(this.disabled||this._suppressNativeEvents||this._pointerMode==="custom")return;let e=t.target,i=this._parseInputValue(e);if(this._cleanupPointerTracking(),this._keyboardStepping){this._draft=i,this._pendingKeyboardValue=i,this._kbCommitTimer!==null&&clearTimeout(this._kbCommitTimer),this._kbCommitTimer=f(setTimeout(()=>{this._flushKeyboardCommit()},z));return}this._cancelKeyboardCommit(),this._emitCommit(i)}_onTickClick(t){if(this.disabled)return;let e=this._clamp(t);if(this._cleanupPointerTracking(),!this.autoModulated&&e===this._clamp(this.value)){this._cancelDraft();return}this._cancelKeyboardCommit(),this._emitCommit(e)}_tickValues(){let{lo:t,hi:e}=this._bounds(),i=this._clamp(t),n=this._clamp(e),a=[i,20,40,60,80,n],s=[];for(let r of a)if(r>=i&&r<=n&&!s.includes(r)){if(r!==i&&r!==n&&(r-i<12||n-r<12))continue;s.push(r)}return s}_formatBubbleValue(t,e){if(!e)return String(t);if(e==="%"){let i=this.language.trim()||this.lang.trim()||this.ownerDocument?.documentElement?.lang||"";return T(i)?`${t}\xA0%`:`${t}%`}return`${t}\xA0${e}`}render(){let{lo:t,hi:e}=this._bounds(),i=this._clamp(this._draft??this.value),n=this._percentOf(i),a=n/100,s=i<=t,r=s?"is-at-min":a>=1?"is-at-max":"",o=typeof this.measured=="number"&&Number.isFinite(this.measured)?this._clamp(this.measured):null,u=o!==null&&Math.abs(o-i)>=B,$=u?this._percentOf(o):0,m=this.showTicks?this._tickValues():[],I=this._stepValue(),_=typeof this.softMax=="number"&&Number.isFinite(this.softMax)&&this.softMax>=t?this._clamp(this.softMax):null,y=_!==null&&_<e,N=`inset-inline-start:${(y?this._percentOf(_):100).toFixed(2)}%`,V=this.autoModulated&&this._draft===null,w=this.description.trim().length>0,g=this._draft!==null,h=this.autoModulated&&this.overrideHint.trim()?this.overrideHint.trim():"",K=this.tone==="supply"||this.tone==="extract"||this.tone==="intensive"?this.tone:"balanced",k=this.label.trim()||"Airflow",c=this.unitLabel.trim(),L=c?`${i} ${c}`:String(i),v=typeof this.measuredText=="string"?this.measuredText.trim():"",D=u&&v?` (${v})`:"",F=h?` \u2014 ${h}`:"",X=`${L}${D}${F}`;return d`
      <div class="mv-slider-wrap">
        <div class="mv-track-outer">
          ${g?d`
                  <div
                    class="mv-drag-bubble"
                    style="inset-inline-start:${n.toFixed(2)}%;--mv-bubble-pct:${n.toFixed(2)}%"
                    aria-hidden="true"
                  >
                    <span>${this._formatBubbleValue(i,c)}</span>
                    ${h?d`<span class="mv-drag-bubble-hint">${h}</span>`:l}
                  </div>
                `:l}
          <div
            class="mv-track-shell tone-${K} ${this.disabled?"is-disabled":""} ${this.pending?"is-pending":""} ${this.paused?"is-paused":""} ${V?"is-auto":""} ${g?"is-dragging":""}"
          >
            <div
              class="mv-fill ${r}"
              style="--mv-fill-frac:${a.toFixed(6)}"
            ></div>
            <span
              class="mv-handle ${s?"is-at-min":""}"
              style="--mv-fill-frac:${a.toFixed(6)}"
              aria-hidden="true"
            ></span>
            ${y?d`<span
                    class="mv-soft-limit-zone"
                    style=${N}
                    aria-hidden="true"
                  ></span>`:l}
            ${u?d`<span
                  class="mv-measured-marker"
                  style="inset-inline-start:clamp(6px, ${$.toFixed(2)}%, calc(100% - 6px))"
                  aria-hidden="true"
                ></span>`:l}
            <input
              class="mv-range-input"
              type="range"
              min=${t}
              max=${e}
              step=${I}
              .value=${S(String(i))}
              ?disabled=${this.disabled}
              aria-label=${k}
              aria-describedby=${w?"mv-slider-desc":l}
              aria-invalid=${this.invalid?"true":l}
              aria-valuetext=${X}
              title=${u&&v&&!g?v:l}
              @keydown=${this._onKeyDown}
              @pointerdown=${this._onPointerDown}
              @pointercancel=${this._onPointerCancel}
              @blur=${this._onBlur}
              @input=${this._onInput}
              @change=${this._onChange}
            />
            ${w?d`<span id="mv-slider-desc" class="mv-sr-only">${this.description}</span>`:l}
          </div>
        </div>
        ${m.length>0?d`
              <div class="mv-ticks" aria-hidden="true">
                ${m.map((p,b)=>{let R=this._percentOf(p),H=b===0?"is-start":b===m.length-1?"is-end":"",W=b===0?"inset-inline-start:0.00%":b===m.length-1?"inset-inline-start:100.00%":`inset-inline-start:${R.toFixed(2)}%`;return d`<button
                    type="button"
                    class="mv-tick ${H} ${p===i?"is-current":""}"
                    tabindex="-1"
                    ?disabled=${this.disabled}
                    aria-label="${k}: ${c?`${p} ${c}`:p}"
                    style=${W}
                    @click=${()=>this._onTickClick(p)}
                  >
                    ${p}
                  </button>`})}
              </div>
            `:l}
      </div>
    `}};P("mv-airflow-slider",x);
