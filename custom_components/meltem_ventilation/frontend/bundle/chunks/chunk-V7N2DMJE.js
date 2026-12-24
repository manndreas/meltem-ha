// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as g}from"./chunk-LXHXWQFC.js";import{b as h,c as a,f as n,h as f,i as x,j as _}from"./chunk-ENORDC6W.js";import{a as b}from"./chunk-LABZDZA5.js";var M=400,K=new Set(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","PageUp","PageDown","Home","End"]),m=class extends f{constructor(){super();this._keyboardStepping=!1;this._kbCommitTimer=null;this._pendingKeyboardValue=null;this.value=0,this.measured=null,this.min=0,this.max=100,this.softMax=null,this.step=1,this.tone="balanced",this.disabled=!1,this.invalid=!1,this.pending=!1,this.autoModulated=!1,this.overrideHint="",this.label="Airflow",this.description="",this.unitLabel="m\xB3/h",this.showTicks=!0,this._draft=null}static{this.styles=[_,h`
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
        padding: 4px 8px 2px;
        border-radius: var(--mv-radius-s, 6px);
        border: 1px solid var(--mv-border-strong);
        background: var(--mv-surface-card);
        color: var(--primary-text-color);
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.22);
        font-size: var(--mv-font-xs);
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
        border-radius: var(--mv-track-radius, var(--mv-radius-m, 10px));
        background: var(--mv-surface-subtle);
        border: 1px solid var(--mv-divider);
        overflow: hidden;
        --mv-slider-accent: var(--primary-color, #03a9f4);
        --mv-slider-auto-border: var(--mv-primary-accent);
      }

      .mv-track-shell.tone-supply {
        --mv-slider-accent: var(--mv-supply-color, #0288d1);
        --mv-slider-auto-border: var(--mv-supply-color, #0288d1);
      }

      .mv-track-shell.tone-extract {
        --mv-slider-accent: var(--mv-extract-color, #f57c00);
        --mv-slider-auto-border: color-mix(in srgb, var(--mv-extract-color, #f57c00) 80%, var(--primary-text-color));
      }

      .mv-track-shell.tone-intensive {
        --mv-slider-accent: var(--mv-intensive-color, #ef6c00);
        --mv-slider-auto-border: color-mix(in srgb, var(--mv-intensive-color, #ef6c00) 80%, var(--primary-text-color));
      }

      .mv-track-shell.is-disabled {
        opacity: 0.55;
      }

      .mv-track-shell:has(.mv-range-input:focus-visible) {
        outline: var(--mv-focus-ring);
        outline-offset: 2px;
      }

      .mv-fill {
        position: absolute;
        inset-block: 0;
        inset-inline-start: 0;
        background: color-mix(in srgb, var(--mv-slider-accent) 26%, transparent);
        border-inline-end: 2px solid var(--mv-slider-accent);
        pointer-events: none;
        transition: width 0.08s ease;
      }

      .mv-track-shell.is-auto .mv-fill {
        background: repeating-linear-gradient(
          -45deg,
          color-mix(in srgb, var(--mv-slider-accent) 22%, transparent) 0 5px,
          color-mix(in srgb, var(--mv-slider-accent) 8%, transparent) 5px 10px
        );
        border-inline-end-style: dashed;
      }

      .mv-track-shell.is-auto .mv-range-input::-webkit-slider-thumb {
        background: var(--mv-surface-card);
        border: 2.5px solid var(--mv-slider-auto-border);
      }

      .mv-track-shell.is-auto .mv-range-input::-moz-range-thumb {
        background: var(--mv-surface-card);
        border: 2.5px solid var(--mv-slider-auto-border);
      }

      .mv-soft-limit-zone {
        position: absolute;
        inset-block: 0;
        inset-inline-end: 0;
        background: repeating-linear-gradient(
          -45deg,
          color-mix(in srgb, var(--warning-color, #f59e0b) 14%, transparent) 0 4px,
          transparent 4px 8px
        );
        border-inline-start: 1.5px dashed color-mix(in srgb, var(--warning-color, #f59e0b) 75%, transparent);
        pointer-events: none;
        z-index: 1;
      }

      .mv-track-shell.is-pending .mv-fill {
        animation: mv-slider-pending 1.2s ease-in-out infinite;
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

      .mv-measured-marker {
        position: absolute;
        top: 50%;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        transform: translate(-50%, -50%);
        background: var(--primary-text-color);
        border: 2px solid var(--mv-surface-card);
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
        pointer-events: none;
        z-index: 2;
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
        cursor: pointer;
      }

      .mv-range-input:focus-visible {
        outline: none;
      }

      .mv-range-input:disabled {
        cursor: not-allowed;
      }

      .mv-range-input::-webkit-slider-thumb {
        appearance: none;
        -webkit-appearance: none;
        width: var(--mv-thumb-width, 18px);
        height: var(--mv-thumb-height, 26px);
        border-radius: var(--mv-thumb-radius, 6px);
        background: var(--mv-slider-accent);
        border: 2px solid var(--mv-surface-card);
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.32);
      }

      .mv-range-input::-moz-range-thumb {
        width: var(--mv-thumb-width, 18px);
        height: var(--mv-thumb-height, 26px);
        border-radius: var(--mv-thumb-radius, 6px);
        background: var(--mv-slider-accent);
        border: 2px solid var(--mv-surface-card);
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.32);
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
        padding: 3px 4px 1px;
        border: none;
        border-radius: var(--mv-radius-s, 6px);
        background: transparent;
        color: var(--secondary-text-color);
        font-family: inherit;
        font-size: var(--mv-font-xs);
        font-weight: 500;
        line-height: 1.2;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        cursor: pointer;
        transform: translateX(-50%);
        transition: color 0.15s ease, background-color 0.15s ease;
      }

      .mv-tick:hover:not(:disabled) {
        color: var(--mv-primary-ink);
        background: var(--mv-hover-bg);
      }

      .mv-tick.is-current {
        color: var(--primary-text-color);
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

      @media (prefers-reduced-motion: reduce) {
        .mv-fill,
        .mv-track-shell.is-pending .mv-fill,
        .mv-tick {
          transition: none;
          animation: none;
        }
      }
    `]}static{this.properties={value:{type:Number},measured:{type:Number},min:{type:Number},max:{type:Number},softMax:{type:Number},step:{type:Number},tone:{type:String},disabled:{type:Boolean},invalid:{type:Boolean},pending:{type:Boolean},autoModulated:{type:Boolean},overrideHint:{type:String},label:{type:String},description:{type:String},unitLabel:{type:String},showTicks:{type:Boolean},_draft:{state:!0}}}disconnectedCallback(){super.disconnectedCallback(),this._cancelKeyboardCommit(),this._draft=null}willUpdate(e){e.has("disabled")&&this.disabled&&(this._cancelKeyboardCommit(),this._draft=null)}_cancelKeyboardCommit(){this._keyboardStepping=!1,this._pendingKeyboardValue=null,this._kbCommitTimer!==null&&(clearTimeout(this._kbCommitTimer),this._kbCommitTimer=null)}_emitCommit(e){this._draft=null;let t=new CustomEvent("airflow-commit",{detail:{value:e},bubbles:!0,composed:!0,cancelable:!0});this.dispatchEvent(t)?this.value=e:this.requestUpdate()}_flushKeyboardCommit(){let e=this._pendingKeyboardValue;this._cancelKeyboardCommit(),e!==null&&!this.disabled&&this._emitCommit(e)}_onKeyDown(e){K.has(e.key)&&(this._keyboardStepping=!0)}_onPointerDown(){this._cancelKeyboardCommit()}_onPointerCancel(){this._cancelKeyboardCommit(),this._draft!==null&&(this._draft=null,this.dispatchEvent(new CustomEvent("airflow-cancel",{bubbles:!0,composed:!0})))}_onBlur(){this._kbCommitTimer!==null?this._flushKeyboardCommit():this._keyboardStepping=!1}_bounds(){let e=Number.isFinite(this.min)?this.min:0,t=Number.isFinite(this.max)&&this.max>e?this.max:Math.max(e+1,100);return{lo:e,hi:t}}_clamp(e){let{lo:t,hi:i}=this._bounds(),s=Number.isFinite(e)?e:t;return Math.min(i,Math.max(t,Math.round(s)))}_percentOf(e){let{lo:t,hi:i}=this._bounds();return(this._clamp(e)-t)/(i-t)*100}_onInput(e){if(this.disabled)return;let t=e.target,i=this._clamp(Number(t.value));this._draft=i,this.dispatchEvent(new CustomEvent("airflow-preview",{detail:{value:i},bubbles:!0,composed:!0}))}_onChange(e){if(this.disabled)return;let t=e.target,i=this._clamp(Number(t.value));if(this._keyboardStepping){this._draft=i,this._pendingKeyboardValue=i,this._kbCommitTimer!==null&&clearTimeout(this._kbCommitTimer),this._kbCommitTimer=setTimeout(()=>{this._flushKeyboardCommit()},M),x(this._kbCommitTimer);return}this._cancelKeyboardCommit(),this._emitCommit(i)}_onTickClick(e){if(this.disabled)return;let t=this._clamp(e);this._cancelKeyboardCommit(),!(!this.autoModulated&&t===this._clamp(this.value))&&this._emitCommit(t)}_tickValues(){let{lo:e,hi:t}=this._bounds(),i=this._clamp(e),s=this._clamp(t),l=[i,20,40,60,80,s],o=[];for(let r of l)if(r>=i&&r<=s&&!o.includes(r)){if(r!==i&&r!==s&&s-r<12)continue;o.push(r)}return o}render(){let e=this._draft??this._clamp(this.value),t=this._percentOf(e),i=typeof this.measured=="number"&&Number.isFinite(this.measured)&&Math.abs(this.measured-e)>=2,s=i?this._percentOf(this.measured):0,l=this.showTicks?this._tickValues():[],{lo:o,hi:r}=this._bounds(),y=Number.isFinite(this.step)&&this.step>0?this.step:1,c=typeof this.softMax=="number"&&Number.isFinite(this.softMax)&&this.softMax>=o&&this.softMax<r,k=c?this._percentOf(this.softMax):100,w=this.autoModulated&&this._draft===null,u=this.description.trim().length>0,$=this._draft!==null,p=this.autoModulated&&this.overrideHint.trim()?this.overrideHint.trim():"";return a`
      <div class="mv-slider-wrap">
        <div class="mv-track-outer">
          ${$?a`
                  <div
                    class="mv-drag-bubble"
                    style="inset-inline-start:${t.toFixed(2)}%;--mv-bubble-pct:${t.toFixed(2)}%"
                    aria-hidden="true"
                  >
                    <span>${e}\u00a0${this.unitLabel}</span>
                    ${p?a`<span class="mv-drag-bubble-hint">${p}</span>`:n}
                  </div>
                `:n}
          <div
            class="mv-track-shell tone-${this.tone} ${this.disabled?"is-disabled":""} ${this.pending?"is-pending":""} ${w?"is-auto":""}"
          >
            <div class="mv-fill" style="width:${t.toFixed(2)}%"></div>
            ${c?a`<span
                    class="mv-soft-limit-zone"
                    style="inset-inline-start:${k.toFixed(2)}%"
                    aria-hidden="true"
                  ></span>`:n}
            ${i?a`<span
                  class="mv-measured-marker"
                  style="inset-inline-start:${s.toFixed(2)}%"
                  aria-hidden="true"
                ></span>`:n}
            <input
              class="mv-range-input"
              type="range"
              min=${o}
              max=${r}
              step=${y}
              .value=${g(String(e))}
              ?disabled=${this.disabled}
              aria-label=${this.label}
              aria-describedby=${u?"mv-slider-desc":n}
              aria-invalid=${this.invalid?"true":n}
              aria-valuetext="${e} ${this.unitLabel}"
              @keydown=${this._onKeyDown}
              @pointerdown=${this._onPointerDown}
              @pointercancel=${this._onPointerCancel}
              @blur=${this._onBlur}
              @input=${this._onInput}
              @change=${this._onChange}
            />
            ${u?a`<span id="mv-slider-desc" class="mv-sr-only">${this.description}</span>`:n}
          </div>
        </div>
        ${l.length>0?a`
              <div class="mv-ticks">
                ${l.map((d,v)=>{let C=this._percentOf(d),T=v===0?"is-start":v===l.length-1?"is-end":"";return a`<button
                    type="button"
                    class="mv-tick ${T} ${d===e?"is-current":""}"
                    tabindex="-1"
                    ?disabled=${this.disabled}
                    aria-label="${this.label}: ${d} ${this.unitLabel}"
                    style="inset-inline-start:${C.toFixed(2)}%"
                    @click=${()=>this._onTickClick(d)}
                  >
                    ${d}
                  </button>`})}
              </div>
            `:n}
      </div>
    `}};b("mv-airflow-slider",m);
