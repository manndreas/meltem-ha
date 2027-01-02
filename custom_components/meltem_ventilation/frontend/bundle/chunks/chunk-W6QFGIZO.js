// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{C as Se,e as N,g as S,h as Y,j as ce}from"./chunk-25MXKWEI.js";var q=globalThis,X=q.ShadowRoot&&(q.ShadyCSS===void 0||q.ShadyCSS.nativeShadow)&&"adoptedStyleSheets"in Document.prototype&&"replace"in CSSStyleSheet.prototype,de=Symbol(),Ae=new WeakMap,P=class{constructor(e,r,n){if(this._$cssResult$=!0,n!==de)throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");this.cssText=e,this.t=r}get styleSheet(){let e=this.o,r=this.t;if(X&&e===void 0){let n=r!==void 0&&r.length===1;n&&(e=Ae.get(r)),e===void 0&&((this.o=e=new CSSStyleSheet).replaceSync(this.cssText),n&&Ae.set(r,e))}return e}toString(){return this.cssText}},Re=t=>new P(typeof t=="string"?t:t+"",void 0,de),b=(t,...e)=>{let r=t.length===1?t[0]:e.reduce((n,o,i)=>n+(a=>{if(a._$cssResult$===!0)return a.cssText;if(typeof a=="number")return a;throw Error("Value passed to 'css' function must be a 'css' function result: "+a+". Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.")})(o)+t[i+1],t[0]);return new P(r,t,de)},Le=(t,e)=>{if(X)t.adoptedStyleSheets=e.map(r=>r instanceof CSSStyleSheet?r:r.styleSheet);else for(let r of e){let n=document.createElement("style"),o=q.litNonce;o!==void 0&&n.setAttribute("nonce",o),n.textContent=r.cssText,t.appendChild(n)}},me=X?t=>t:t=>t instanceof CSSStyleSheet?(e=>{let r="";for(let n of e.cssRules)r+=n.cssText;return Re(r)})(t):t;var{is:Tt,defineProperty:Ct,getOwnPropertyDescriptor:Et,getOwnPropertyNames:$t,getOwnPropertySymbols:St,getPrototypeOf:At}=Object,Z=globalThis,Me=Z.trustedTypes,Rt=Me?Me.emptyScript:"",Lt=Z.reactiveElementPolyfillSupport,U=(t,e)=>t,ue={toAttribute(t,e){switch(e){case Boolean:t=t?Rt:null;break;case Object:case Array:t=t==null?t:JSON.stringify(t)}return t},fromAttribute(t,e){let r=t;switch(e){case Boolean:r=t!==null;break;case Number:r=t===null?null:Number(t);break;case Object:case Array:try{r=JSON.parse(t)}catch{r=null}}return r}},He=(t,e)=>!Tt(t,e),Oe={attribute:!0,type:String,converter:ue,reflect:!1,useDefault:!1,hasChanged:He};Symbol.metadata??=Symbol("metadata"),Z.litPropertyMetadata??=new WeakMap;var C=class extends HTMLElement{static addInitializer(e){this._$Ei(),(this.l??=[]).push(e)}static get observedAttributes(){return this.finalize(),this._$Eh&&[...this._$Eh.keys()]}static createProperty(e,r=Oe){if(r.state&&(r.attribute=!1),this._$Ei(),this.prototype.hasOwnProperty(e)&&((r=Object.create(r)).wrapped=!0),this.elementProperties.set(e,r),!r.noAccessor){let n=Symbol(),o=this.getPropertyDescriptor(e,n,r);o!==void 0&&Ct(this.prototype,e,o)}}static getPropertyDescriptor(e,r,n){let{get:o,set:i}=Et(this.prototype,e)??{get(){return this[r]},set(a){this[r]=a}};return{get:o,set(a){let c=o?.call(this);i?.call(this,a),this.requestUpdate(e,c,n)},configurable:!0,enumerable:!0}}static getPropertyOptions(e){return this.elementProperties.get(e)??Oe}static _$Ei(){if(this.hasOwnProperty(U("elementProperties")))return;let e=At(this);e.finalize(),e.l!==void 0&&(this.l=[...e.l]),this.elementProperties=new Map(e.elementProperties)}static finalize(){if(this.hasOwnProperty(U("finalized")))return;if(this.finalized=!0,this._$Ei(),this.hasOwnProperty(U("properties"))){let r=this.properties,n=[...$t(r),...St(r)];for(let o of n)this.createProperty(o,r[o])}let e=this[Symbol.metadata];if(e!==null){let r=litPropertyMetadata.get(e);if(r!==void 0)for(let[n,o]of r)this.elementProperties.set(n,o)}this._$Eh=new Map;for(let[r,n]of this.elementProperties){let o=this._$Eu(r,n);o!==void 0&&this._$Eh.set(o,r)}this.elementStyles=this.finalizeStyles(this.styles)}static finalizeStyles(e){let r=[];if(Array.isArray(e)){let n=new Set(e.flat(1/0).reverse());for(let o of n)r.unshift(me(o))}else e!==void 0&&r.push(me(e));return r}static _$Eu(e,r){let n=r.attribute;return n===!1?void 0:typeof n=="string"?n:typeof e=="string"?e.toLowerCase():void 0}constructor(){super(),this._$Ep=void 0,this.isUpdatePending=!1,this.hasUpdated=!1,this._$Em=null,this._$Ev()}_$Ev(){this._$ES=new Promise(e=>this.enableUpdating=e),this._$AL=new Map,this._$E_(),this.requestUpdate(),this.constructor.l?.forEach(e=>e(this))}addController(e){(this._$EO??=new Set).add(e),this.renderRoot!==void 0&&this.isConnected&&e.hostConnected?.()}removeController(e){this._$EO?.delete(e)}_$E_(){let e=new Map,r=this.constructor.elementProperties;for(let n of r.keys())this.hasOwnProperty(n)&&(e.set(n,this[n]),delete this[n]);e.size>0&&(this._$Ep=e)}createRenderRoot(){let e=this.shadowRoot??this.attachShadow(this.constructor.shadowRootOptions);return Le(e,this.constructor.elementStyles),e}connectedCallback(){this.renderRoot??=this.createRenderRoot(),this.enableUpdating(!0),this._$EO?.forEach(e=>e.hostConnected?.())}enableUpdating(e){}disconnectedCallback(){this._$EO?.forEach(e=>e.hostDisconnected?.())}attributeChangedCallback(e,r,n){this._$AK(e,n)}_$ET(e,r){let n=this.constructor.elementProperties.get(e),o=this.constructor._$Eu(e,n);if(o!==void 0&&n.reflect===!0){let i=(n.converter?.toAttribute!==void 0?n.converter:ue).toAttribute(r,n.type);this._$Em=e,i==null?this.removeAttribute(o):this.setAttribute(o,i),this._$Em=null}}_$AK(e,r){let n=this.constructor,o=n._$Eh.get(e);if(o!==void 0&&this._$Em!==o){let i=n.getPropertyOptions(o),a=typeof i.converter=="function"?{fromAttribute:i.converter}:i.converter?.fromAttribute!==void 0?i.converter:ue;this._$Em=o;let c=a.fromAttribute(r,i.type);this[o]=c??this._$Ej?.get(o)??c,this._$Em=null}}requestUpdate(e,r,n,o=!1,i){if(e!==void 0){let a=this.constructor;if(o===!1&&(i=this[e]),n??=a.getPropertyOptions(e),!((n.hasChanged??He)(i,r)||n.useDefault&&n.reflect&&i===this._$Ej?.get(e)&&!this.hasAttribute(a._$Eu(e,n))))return;this.C(e,r,n)}this.isUpdatePending===!1&&(this._$ES=this._$EP())}C(e,r,{useDefault:n,reflect:o,wrapped:i},a){n&&!(this._$Ej??=new Map).has(e)&&(this._$Ej.set(e,a??r??this[e]),i!==!0||a!==void 0)||(this._$AL.has(e)||(this.hasUpdated||n||(r=void 0),this._$AL.set(e,r)),o===!0&&this._$Em!==e&&(this._$Eq??=new Set).add(e))}async _$EP(){this.isUpdatePending=!0;try{await this._$ES}catch(r){Promise.reject(r)}let e=this.scheduleUpdate();return e!=null&&await e,!this.isUpdatePending}scheduleUpdate(){return this.performUpdate()}performUpdate(){if(!this.isUpdatePending)return;if(!this.hasUpdated){if(this.renderRoot??=this.createRenderRoot(),this._$Ep){for(let[o,i]of this._$Ep)this[o]=i;this._$Ep=void 0}let n=this.constructor.elementProperties;if(n.size>0)for(let[o,i]of n){let{wrapped:a}=i,c=this[o];a!==!0||this._$AL.has(o)||c===void 0||this.C(o,void 0,i,c)}}let e=!1,r=this._$AL;try{e=this.shouldUpdate(r),e?(this.willUpdate(r),this._$EO?.forEach(n=>n.hostUpdate?.()),this.update(r)):this._$EM()}catch(n){throw e=!1,this._$EM(),n}e&&this._$AE(r)}willUpdate(e){}_$AE(e){this._$EO?.forEach(r=>r.hostUpdated?.()),this.hasUpdated||(this.hasUpdated=!0,this.firstUpdated(e)),this.updated(e)}_$EM(){this._$AL=new Map,this.isUpdatePending=!1}get updateComplete(){return this.getUpdateComplete()}getUpdateComplete(){return this._$ES}shouldUpdate(e){return!0}update(e){this._$Eq&&=this._$Eq.forEach(r=>this._$ET(r,this[r])),this._$EM()}updated(e){}firstUpdated(e){}};C.elementStyles=[],C.shadowRootOptions={mode:"open"},C[U("elementProperties")]=new Map,C[U("finalized")]=new Map,Lt?.({ReactiveElement:C}),(Z.reactiveElementVersions??=[]).push("2.1.2");var pe=globalThis,Ne=t=>t,Q=pe.trustedTypes,De=Q?Q.createPolicy("lit-html",{createHTML:t=>t}):void 0,he="$lit$",E=`lit$${Math.random().toFixed(9).slice(2)}$`,fe="?"+E,Mt=`<${fe}>`,L=document,V=()=>L.createComment(""),W=t=>t===null||typeof t!="object"&&typeof t!="function",be=Array.isArray,Ke=t=>be(t)||typeof t?.[Symbol.iterator]=="function",ve=`[ 	
\f\r]`,K=/<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g,Ie=/-->/g,Be=/>/g,A=RegExp(`>|${ve}(?:([^\\s"'>=/]+)(${ve}*=${ve}*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`,"g"),ze=/'/g,Pe=/"/g,Ve=/^(?:script|style|textarea|title)$/i,ge=t=>(e,...r)=>({_$litType$:t,strings:e,values:r}),m=ge(1),ye=ge(2),Kr=ge(3),y=Symbol.for("lit-noChange"),l=Symbol.for("lit-nothing"),Ue=new WeakMap,R=L.createTreeWalker(L,129);function We(t,e){if(!be(t)||!t.hasOwnProperty("raw"))throw Error("invalid template strings array");return De!==void 0?De.createHTML(e):e}var je=(t,e)=>{let r=t.length-1,n=[],o,i=e===2?"<svg>":e===3?"<math>":"",a=K;for(let c=0;c<r;c++){let s=t[c],d,v,u=-1,p=0;for(;p<s.length&&(a.lastIndex=p,v=a.exec(s),v!==null);)p=a.lastIndex,a===K?v[1]==="!--"?a=Ie:v[1]!==void 0?a=Be:v[2]!==void 0?(Ve.test(v[2])&&(o=RegExp("</"+v[2],"g")),a=A):v[3]!==void 0&&(a=A):a===A?v[0]===">"?(a=o??K,u=-1):v[1]===void 0?u=-2:(u=a.lastIndex-v[2].length,d=v[1],a=v[3]===void 0?A:v[3]==='"'?Pe:ze):a===Pe||a===ze?a=A:a===Ie||a===Be?a=K:(a=A,o=void 0);let h=a===A&&t[c+1].startsWith("/>")?" ":"";i+=a===K?s+Mt:u>=0?(n.push(d),s.slice(0,u)+he+s.slice(u)+E+h):s+E+(u===-2?c:h)}return[We(t,i+(t[r]||"<?>")+(e===2?"</svg>":e===3?"</math>":"")),n]},j=class t{constructor({strings:e,_$litType$:r},n){let o;this.parts=[];let i=0,a=0,c=e.length-1,s=this.parts,[d,v]=je(e,r);if(this.el=t.createElement(d,n),R.currentNode=this.el.content,r===2||r===3){let u=this.el.content.firstChild;u.replaceWith(...u.childNodes)}for(;(o=R.nextNode())!==null&&s.length<c;){if(o.nodeType===1){if(o.hasAttributes())for(let u of o.getAttributeNames())if(u.endsWith(he)){let p=v[a++],h=o.getAttribute(u).split(E),f=/([.?@])?(.*)/.exec(p);s.push({type:1,index:i,name:f[2],strings:h,ctor:f[1]==="."?ee:f[1]==="?"?te:f[1]==="@"?re:O}),o.removeAttribute(u)}else u.startsWith(E)&&(s.push({type:6,index:i}),o.removeAttribute(u));if(Ve.test(o.tagName)){let u=o.textContent.split(E),p=u.length-1;if(p>0){o.textContent=Q?Q.emptyScript:"";for(let h=0;h<p;h++)o.append(u[h],V()),R.nextNode(),s.push({type:2,index:++i});o.append(u[p],V())}}}else if(o.nodeType===8)if(o.data===fe)s.push({type:2,index:i});else{let u=-1;for(;(u=o.data.indexOf(E,u+1))!==-1;)s.push({type:7,index:i}),u+=E.length-1}i++}}static createElement(e,r){let n=L.createElement("template");return n.innerHTML=e,n}};function M(t,e,r=t,n){if(e===y)return e;let o=n!==void 0?r._$Co?.[n]:r._$Cl,i=W(e)?void 0:e._$litDirective$;return o?.constructor!==i&&(o?._$AO?.(!1),i===void 0?o=void 0:(o=new i(t),o._$AT(t,r,n)),n!==void 0?(r._$Co??=[])[n]=o:r._$Cl=o),o!==void 0&&(e=M(t,o._$AS(t,e.values),o,n)),e}var J=class{constructor(e,r){this._$AV=[],this._$AN=void 0,this._$AD=e,this._$AM=r}get parentNode(){return this._$AM.parentNode}get _$AU(){return this._$AM._$AU}u(e){let{el:{content:r},parts:n}=this._$AD,o=(e?.creationScope??L).importNode(r,!0);R.currentNode=o;let i=R.nextNode(),a=0,c=0,s=n[0];for(;s!==void 0;){if(a===s.index){let d;s.type===2?d=new D(i,i.nextSibling,this,e):s.type===1?d=new s.ctor(i,s.name,s.strings,this,e):s.type===6&&(d=new ne(i,this,e)),this._$AV.push(d),s=n[++c]}a!==s?.index&&(i=R.nextNode(),a++)}return R.currentNode=L,o}p(e){let r=0;for(let n of this._$AV)n!==void 0&&(n.strings!==void 0?(n._$AI(e,n,r),r+=n.strings.length-2):n._$AI(e[r])),r++}},D=class t{get _$AU(){return this._$AM?._$AU??this._$Cv}constructor(e,r,n,o){this.type=2,this._$AH=l,this._$AN=void 0,this._$AA=e,this._$AB=r,this._$AM=n,this.options=o,this._$Cv=o?.isConnected??!0}get parentNode(){let e=this._$AA.parentNode,r=this._$AM;return r!==void 0&&e?.nodeType===11&&(e=r.parentNode),e}get startNode(){return this._$AA}get endNode(){return this._$AB}_$AI(e,r=this){e=M(this,e,r),W(e)?e===l||e==null||e===""?(this._$AH!==l&&this._$AR(),this._$AH=l):e!==this._$AH&&e!==y&&this._(e):e._$litType$!==void 0?this.$(e):e.nodeType!==void 0?this.T(e):Ke(e)?this.k(e):this._(e)}O(e){return this._$AA.parentNode.insertBefore(e,this._$AB)}T(e){this._$AH!==e&&(this._$AR(),this._$AH=this.O(e))}_(e){this._$AH!==l&&W(this._$AH)?this._$AA.nextSibling.data=e:this.T(L.createTextNode(e)),this._$AH=e}$(e){let{values:r,_$litType$:n}=e,o=typeof n=="number"?this._$AC(e):(n.el===void 0&&(n.el=j.createElement(We(n.h,n.h[0]),this.options)),n);if(this._$AH?._$AD===o)this._$AH.p(r);else{let i=new J(o,this),a=i.u(this.options);i.p(r),this.T(a),this._$AH=i}}_$AC(e){let r=Ue.get(e.strings);return r===void 0&&Ue.set(e.strings,r=new j(e)),r}k(e){be(this._$AH)||(this._$AH=[],this._$AR());let r=this._$AH,n,o=0;for(let i of e)o===r.length?r.push(n=new t(this.O(V()),this.O(V()),this,this.options)):n=r[o],n._$AI(i),o++;o<r.length&&(this._$AR(n&&n._$AB.nextSibling,o),r.length=o)}_$AR(e=this._$AA.nextSibling,r){for(this._$AP?.(!1,!0,r);e!==this._$AB;){let n=Ne(e).nextSibling;Ne(e).remove(),e=n}}setConnected(e){this._$AM===void 0&&(this._$Cv=e,this._$AP?.(e))}},O=class{get tagName(){return this.element.tagName}get _$AU(){return this._$AM._$AU}constructor(e,r,n,o,i){this.type=1,this._$AH=l,this._$AN=void 0,this.element=e,this.name=r,this._$AM=o,this.options=i,n.length>2||n[0]!==""||n[1]!==""?(this._$AH=Array(n.length-1).fill(new String),this.strings=n):this._$AH=l}_$AI(e,r=this,n,o){let i=this.strings,a=!1;if(i===void 0)e=M(this,e,r,0),a=!W(e)||e!==this._$AH&&e!==y,a&&(this._$AH=e);else{let c=e,s,d;for(e=i[0],s=0;s<i.length-1;s++)d=M(this,c[n+s],r,s),d===y&&(d=this._$AH[s]),a||=!W(d)||d!==this._$AH[s],d===l?e=l:e!==l&&(e+=(d??"")+i[s+1]),this._$AH[s]=d}a&&!o&&this.j(e)}j(e){e===l?this.element.removeAttribute(this.name):this.element.setAttribute(this.name,e??"")}},ee=class extends O{constructor(){super(...arguments),this.type=3}j(e){this.element[this.name]=e===l?void 0:e}},te=class extends O{constructor(){super(...arguments),this.type=4}j(e){this.element.toggleAttribute(this.name,!!e&&e!==l)}},re=class extends O{constructor(e,r,n,o,i){super(e,r,n,o,i),this.type=5}_$AI(e,r=this){if((e=M(this,e,r,0)??l)===y)return;let n=this._$AH,o=e===l&&n!==l||e.capture!==n.capture||e.once!==n.once||e.passive!==n.passive,i=e!==l&&(n===l||o);o&&this.element.removeEventListener(this.name,this,n),i&&this.element.addEventListener(this.name,this,e),this._$AH=e}handleEvent(e){typeof this._$AH=="function"?this._$AH.call(this.options?.host??this.element,e):this._$AH.handleEvent(e)}},ne=class{constructor(e,r,n){this.element=e,this.type=6,this._$AN=void 0,this._$AM=r,this.options=n}get _$AU(){return this._$AM._$AU}_$AI(e){M(this,e)}},Ge={M:he,P:E,A:fe,C:1,L:je,R:J,D:Ke,V:M,I:D,H:O,N:te,U:re,B:ee,F:ne},Ot=pe.litHtmlPolyfillSupport;Ot?.(j,D),(pe.litHtmlVersions??=[]).push("3.3.3");var Fe=(t,e,r)=>{let n=r?.renderBefore??e,o=n._$litPart$;if(o===void 0){let i=r?.renderBefore??null;n._$litPart$=o=new D(e.insertBefore(V(),i),i,void 0,r??{})}return o._$AI(t),o};var xe=globalThis,I=class extends C{constructor(){super(...arguments),this.renderOptions={host:this},this._$Do=void 0}createRenderRoot(){let e=super.createRenderRoot();return this.renderOptions.renderBefore??=e.firstChild,e}update(e){let r=this.render();this.hasUpdated||(this.renderOptions.isConnected=this.isConnected),super.update(e),this._$Do=Fe(r,this.renderRoot,this.renderOptions)}connectedCallback(){super.connectedCallback(),this._$Do?.setConnected(!0)}disconnectedCallback(){super.disconnectedCallback(),this._$Do?.setConnected(!1)}render(){return y}};I._$litElement$=!0,I.finalized=!0,xe.litElementHydrateSupport?.({LitElement:I});var Ht=xe.litElementPolyfillSupport;Ht?.({LitElement:I});(xe.litElementVersions??=[]).push("4.2.2");function oe(t){return typeof t=="object"&&t!==null&&"unref"in t&&typeof t.unref=="function"&&t.unref(),t}var Nt=b`
  .mv-disclosure {
    border: 1px solid var(--mv-divider);
    border-radius: var(--mv-radius-m);
    overflow: hidden;
  }

  .mv-disclosure-btn {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    margin: 0;
    padding: 10px 12px;
    border: none;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    cursor: pointer;
    text-align: start;
    transition:
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-disclosure-btn:hover:not(:disabled) {
    background: var(--mv-state-hover);
  }

  .mv-disclosure-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mv-disclosure-btn:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: -2px;
  }

  .mv-disclosure-left {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    overflow-wrap: break-word;
  }

  .mv-disclosure-left > ha-icon {
    --mdc-icon-size: 18px;
    color: var(--mv-subtle-muted);
  }

  .mv-disclosure-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  .mv-disclosure-chevron {
    transition: transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-disclosure-chevron.is-open {
    transform: rotate(180deg);
  }

  .mv-disclosure-chevron[icon="mdi:chevron-right"].is-open {
    transform: rotate(90deg);
  }

  .mv-disclosure-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px 12px 12px;
    border-block-start: 1px solid var(--mv-divider);
    background: var(--mv-surface-tonal);
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  @media (forced-colors: active) {
    .mv-disclosure {
      border: 1px solid CanvasText;
    }

    .mv-disclosure-body {
      border-block-start-color: CanvasText;
    }

    .mv-disclosure-btn:disabled {
      color: GrayText;
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-disclosure-btn,
    .mv-disclosure-chevron {
      transition: none;
    }

    .mv-disclosure-body {
      animation: none;
    }
  }
`;var Dt=b`
  .mv-segmented {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 2px;
    padding: 3px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-recessed);
    border: none;
    max-width: 100%;
  }

  .mv-seg-btn {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 30px;
    margin: 0;
    padding: 5px 11px;
    border-radius: var(--mv-radius-pill);
    border: none;
    background: transparent;
    color: var(--mv-subtle-muted);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    vertical-align: middle;
    max-width: 100%;
    cursor: pointer;
    --mdc-icon-size: 15px;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard);
  }

  /* Declared before active states at equal specificity so hovering active segments stays steady. */
  .mv-seg-btn:hover:where(:not(:disabled)) {
    color: var(--primary-text-color, #212121);
    background: var(--mv-state-hover);
  }

  /* Material 3 active segment: tonal fill + >= 3.0:1 inset accent ring for WCAG 1.4.11 in Light & Dark. */
  .mv-seg-btn.is-active,
  .mv-seg-btn[aria-selected="true"],
  .mv-seg-btn[aria-pressed="true"] {
    background: var(--mv-active-fill);
    color: var(--primary-text-color, #212121);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-seg-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  @supports (text-box: trim-both cap alphabetic) {
    :where(.mv-seg-btn)
      > span:where(:not(.mv-sr-only):not(.mv-chip-truncate):not(.mv-truncate)) {
      text-box: trim-both cap alphabetic;
    }
  }

  @media (pointer: coarse) {
    .mv-seg-btn {
      min-height: 40px;
    }
  }

  @media (forced-colors: active) {
    .mv-segmented {
      border: 1px solid CanvasText;
    }

    .mv-seg-btn {
      border: 1px solid transparent;
    }

    button.mv-seg-btn.is-active,
    button.mv-seg-btn[aria-selected="true"],
    button.mv-seg-btn[aria-pressed="true"] {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
      box-shadow: none;
    }

    button.mv-seg-btn.is-active ha-icon,
    button.mv-seg-btn[aria-selected="true"] ha-icon,
    button.mv-seg-btn[aria-pressed="true"] ha-icon {
      color: HighlightText;
    }

    button.mv-seg-btn:disabled,
    .mv-seg-btn:disabled {
      forced-color-adjust: auto;
      background: ButtonFace;
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }

    button.mv-seg-btn:disabled ha-icon {
      color: GrayText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-seg-btn {
      transition: none;
    }
  }
`,It=b`
  .mv-select {
    appearance: none;
    -webkit-appearance: none;
    box-sizing: border-box;
    min-height: 40px;
    height: 40px;
    padding-block: 0;
    padding-inline: 12px 36px;
    border-radius: var(--mv-radius-m, 10px);
    border: 1px solid
      var(
        --mv-control-border,
        color-mix(in oklab, var(--primary-text-color, #212121) 68%, var(--mv-surface-card, #fff))
      );
    background-color: var(--mv-surface-tonal, rgba(127, 127, 127, 0.08));
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%236c7785' stroke-width='2.25' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 11px center;
    background-size: 16px 16px;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m, 0.875rem);
    font-weight: 500;
    line-height: 1.25;
    cursor: pointer;
    transition:
      border-color var(--mv-dur-normal, 160ms) var(--mv-ease-standard, cubic-bezier(0.2, 0, 0, 1)),
      background-color var(--mv-dur-normal, 160ms)
        var(--mv-ease-standard, cubic-bezier(0.2, 0, 0, 1));
  }

  .mv-select option {
    background-color: var(--mv-surface-overlay, var(--mv-surface-card, #fff));
    color: var(--primary-text-color, #212121);
  }

  .mv-select:dir(rtl),
  :host(:dir(rtl)) .mv-select {
    background-position: left 11px center;
  }

  .mv-select:hover:not(:disabled) {
    border-color: var(--mv-primary-accent, #0277bd);
    background-color: var(--mv-surface-tonal-hover, rgba(127, 127, 127, 0.12));
  }

  .mv-select:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  @media (forced-colors: active) {
    select.mv-select {
      appearance: auto;
      -webkit-appearance: auto;
      background-image: none;
      padding-inline-end: 10px;
      border: 1px solid ButtonBorder;
      background-color: Field;
      color: FieldText;
    }

    select.mv-select:disabled {
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-select {
      transition: none;
    }
  }
`,an=b`
  .mv-switch {
    appearance: none;
    box-sizing: border-box;
    position: relative;
    display: inline-flex;
    align-items: center;
    width: 44px;
    height: 26px;
    margin: 0;
    padding: 3px;
    border-radius: var(--mv-radius-pill);
    border: 1.5px solid var(--mv-control-border);
    background: var(--mv-surface-recessed);
    cursor: pointer;
    flex-shrink: 0;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      border-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-switch[aria-checked="true"],
  .mv-switch.is-checked {
    background: var(--mv-primary-fill);
    border-color: var(--mv-primary-fill);
  }

  .mv-switch:disabled {
    opacity: var(--mv-switch-disabled-opacity, 0.5);
    cursor: not-allowed;
  }

  .mv-switch-thumb {
    display: block;
    width: 18px;
    height: 18px;
    border-radius: var(--mv-radius-pill);
    background: var(--primary-text-color, #212121);
    transition:
      transform var(--mv-dur-normal) var(--mv-ease-standard),
      background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-switch[aria-checked="true"] .mv-switch-thumb,
  .mv-switch.is-checked .mv-switch-thumb {
    transform: translateX(18px);
    background: var(--mv-switch-thumb-active, #ffffff);
  }

  :host(:dir(rtl)) .mv-switch[aria-checked="true"] .mv-switch-thumb,
  :host(:dir(rtl)) .mv-switch.is-checked .mv-switch-thumb {
    transform: translateX(-18px);
  }

  /* Compact decorative switch track embedded inside a labeled toggle button. */
  .mv-switch.is-compact {
    width: 32px;
    height: 18px;
    padding: 1px;
    border: 1px solid color-mix(in oklab, var(--primary-text-color, #212121) 28%, transparent);
    background: var(--mv-control-border);
    cursor: inherit;
  }

  .mv-switch.is-compact .mv-switch-thumb {
    width: 14px;
    height: 14px;
    background: var(--mv-switch-thumb-active, #ffffff);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
    transform: translateX(0);
    transition: transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-switch.is-compact[aria-checked="true"],
  .mv-switch.is-compact.is-checked {
    background: var(--mv-slider-fill-balanced);
    border-color: var(--mv-primary-accent);
  }

  .mv-switch.is-compact[aria-checked="true"] .mv-switch-thumb,
  .mv-switch.is-compact.is-checked .mv-switch-thumb {
    transform: translateX(14px);
    background: var(--mv-switch-thumb-active, #ffffff);
  }

  :host(:dir(rtl)) .mv-switch.is-compact[aria-checked="true"] .mv-switch-thumb,
  :host(:dir(rtl)) .mv-switch.is-compact.is-checked .mv-switch-thumb {
    transform: translateX(-14px);
  }

  @media (pointer: coarse) {
    .mv-switch:not(.is-compact) {
      min-height: 28px;
    }
  }

  @media (forced-colors: active) {
    .mv-switch {
      border-color: ButtonBorder;
      background: Canvas;
    }

    .mv-switch.is-compact {
      border: 1px solid ButtonBorder;
      background: Canvas;
    }

    .mv-switch[aria-checked="true"],
    .mv-switch.is-checked,
    .mv-switch.is-compact[aria-checked="true"],
    .mv-switch.is-compact.is-checked {
      forced-color-adjust: none;
      border-color: Highlight;
      background: Highlight;
      box-shadow: none;
    }

    .mv-switch-thumb,
    .mv-switch.is-compact .mv-switch-thumb {
      background: ButtonText;
    }

    .mv-switch[aria-checked="true"] .mv-switch-thumb,
    .mv-switch.is-checked .mv-switch-thumb,
    .mv-switch.is-compact[aria-checked="true"] .mv-switch-thumb,
    .mv-switch.is-compact.is-checked .mv-switch-thumb {
      background: HighlightText;
    }

    .mv-switch:disabled,
    .mv-switch.is-compact:disabled {
      forced-color-adjust: auto;
      background: ButtonFace;
      border-color: GrayText;
      opacity: 1;
    }

    .mv-switch:disabled .mv-switch-thumb,
    .mv-switch.is-compact:disabled .mv-switch-thumb {
      background: GrayText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-switch,
    .mv-switch-thumb,
    .mv-switch.is-compact .mv-switch-thumb {
      transition: none;
    }
  }
`;var Bt=b`
  .mv-menu-anchor {
    position: relative;
    display: inline-flex;
    align-items: center;
  }

  .mv-menu-panel {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: max-content;
    min-width: max(220px, 100%);
    max-width: min(320px, calc(100vw - 24px));
    max-height: min(420px, calc(100dvh - 96px));
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 6px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-border-overlay);
    background: var(--mv-surface-overlay);
    color: var(--primary-text-color, #212121);
    box-shadow: var(--mv-shadow-popover);
    animation: mv-panel-in var(--mv-dur-fast) var(--mv-ease-out) backwards;
  }

  .mv-menu-panel:not([popover]) {
    position: absolute;
    top: calc(100% + 6px);
    inset-inline-end: 0;
    z-index: 40;
  }

  .mv-menu-panel:not([popover]).is-align-start {
    inset-inline-start: 0;
    inset-inline-end: auto;
  }

  .mv-menu-panel:not([popover])[data-popout-placement="above"] {
    top: auto;
    bottom: calc(100% + 6px);
  }

  .mv-menu-panel:not([popover])[data-popout-shifted] {
    translate: var(--mv-popout-shift-x, 0px) 0;
  }

  /* Top-layer popover menus: never set inset: auto outside @supports so unsupported browsers keep sane placement when inline fixed coords are absent. */
  [popover].mv-menu-panel {
    margin: 0;
    min-width: 220px;
    max-height: min(420px, calc(100dvh - 96px));
    overflow-y: auto;
    overscroll-behavior: contain;
    border: 1px solid var(--mv-border-overlay);
    background: var(--mv-surface-overlay);
  }

  [popover].mv-menu-panel:not(:popover-open) {
    display: none;
  }

  @supports not selector(:popover-open) {
    [popover].mv-menu-panel:not(.\:popover-open) {
      display: none;
    }
  }

  [popover].mv-menu-panel:is(:popover-open, .\:popover-open) {
    display: flex;
  }

  /* Progressive CSS Anchor Positioning only when explicitly opted in via data-mv-anchor-popover. */
  @supports (position-area: block-end) {
    [popover].mv-menu-panel[data-mv-anchor-popover] {
      inset: auto;
      margin: 0;
      position-area: block-end span-inline-start;
      position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline;
    }

    [popover].mv-menu-panel[data-mv-anchor-popover].is-align-start {
      position-area: block-end span-inline-end;
    }
  }

  .mv-menu-item {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: 36px;
    margin: 0;
    padding: 7px 10px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 500;
    line-height: var(--mv-lh-tight);
    text-align: start;
    text-decoration: none;
    cursor: pointer;
    --mdc-icon-size: 18px;
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .mv-menu-item ha-icon {
    color: var(--mv-subtle-muted);
  }

  .mv-menu-item:hover:not(:disabled):not([aria-disabled="true"]) {
    background: var(--mv-surface-tonal);
  }

  .mv-menu-item:active:not(:disabled):not([aria-disabled="true"]) {
    background: var(--mv-surface-tonal-hover);
  }

  .mv-menu-item:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: -2px;
  }

  .mv-menu-item.is-active,
  .mv-menu-item[aria-checked="true"] {
    background: var(--mv-active-fill);
    color: var(--primary-text-color, #212121);
    font-weight: 600;
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-menu-item.is-active ha-icon,
  .mv-menu-item[aria-checked="true"] ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-menu-item.is-active:hover:not(:disabled):not([aria-disabled="true"]),
  .mv-menu-item[aria-checked="true"]:hover:not(:disabled):not([aria-disabled="true"]) {
    background: var(--mv-active-fill-hover);
  }

  .mv-menu-item.is-danger {
    color: var(--mv-error-ink);
  }

  .mv-menu-item.is-danger ha-icon {
    color: var(--mv-error-ink);
  }

  .mv-menu-item.is-danger:hover:not(:disabled):not([aria-disabled="true"]) {
    background: var(--mv-tint-error);
  }

  .mv-menu-item.is-danger:active:not(:disabled):not([aria-disabled="true"]) {
    background: color-mix(in oklab, var(--error-color, #e53935) 20%, var(--mv-surface-card));
  }

  .mv-menu-item:disabled,
  .mv-menu-item[aria-disabled="true"] {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mv-menu-item-meta {
    margin-inline-start: auto;
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .mv-menu-divider {
    height: 1px;
    border: 0;
    margin: 4px 6px;
    background: var(--mv-divider);
  }

  .mv-menu-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 10px;
    border-block-start: 1px solid var(--mv-divider);
    margin-block-start: 2px;
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
  }

  @supports (text-box: trim-both cap alphabetic) {
    :where(.mv-menu-item)
      > span:where(:not(.mv-sr-only):not(.mv-chip-truncate):not(.mv-truncate)) {
      text-box: trim-both cap alphabetic;
    }
  }

  @media (pointer: coarse) {
    .mv-menu-item {
      min-height: 44px;
    }
  }

  @media (forced-colors: active) {
    .mv-menu-panel {
      border-color: CanvasText;
    }

    .mv-menu-item.is-active,
    .mv-menu-item[aria-checked="true"] {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border: 1px solid Highlight;
      box-shadow: none;
    }

    .mv-menu-item.is-active ha-icon,
    .mv-menu-item[aria-checked="true"] ha-icon,
    .mv-menu-item.is-active .mv-menu-item-meta,
    .mv-menu-item[aria-checked="true"] .mv-menu-item-meta {
      color: HighlightText;
    }

    .mv-menu-item:disabled,
    .mv-menu-item[aria-disabled="true"] {
      forced-color-adjust: auto;
      background: Canvas;
      color: GrayText;
      opacity: 1;
    }

    .mv-menu-item:disabled ha-icon,
    .mv-menu-item[aria-disabled="true"] ha-icon,
    .mv-menu-item:disabled .mv-menu-item-meta,
    .mv-menu-item[aria-disabled="true"] .mv-menu-item-meta {
      color: GrayText;
    }

    .mv-menu-divider {
      background: CanvasText;
    }

    .mv-menu-footer {
      border-block-start-color: CanvasText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-menu-panel {
      animation: none;
    }
    .mv-menu-item {
      transition: none;
    }
  }
`;var zt=b`
  :host {
    display: block;

    /* HA-native 1:1 typography scale with a >= 12px readability floor (HA xs=10px omitted) */
    --mv-font-s: max(12px, var(--ha-font-size-s, 0.75rem));
    --mv-font-m: var(--ha-font-size-m, 0.875rem);
    --mv-font-l: var(--ha-font-size-l, 1rem);
    --mv-font-xl: var(--ha-font-size-xl, 1.25rem);
    --mv-font-2xl: var(--ha-font-size-2xl, 1.5rem);
    --mv-font-kpi: var(--mv-font-xl);
    --mv-font-hero: var(--mv-font-2xl);
    --mv-card-title-size: calc(var(--ha-font-size-l, 1rem) + 2px);

    --mv-lh-tight: var(--ha-line-height-condensed, 1.28);
    --mv-lh-normal: var(--ha-line-height-normal, 1.45);

    /* Spacing, badge & elevation tokens */
    --mv-space-1: 4px;
    --mv-space-2: 8px;
    --mv-space-3: 12px;
    --mv-space-4: 16px;
    --mv-space-5: 20px;
    --mv-card-pad: 16px;
    --mv-badge-size: 36px;
    --mv-shadow-popover: 0 4px 16px rgba(0, 0, 0, 0.22);

    /* Material 3 radii aligned with HA public border-radius tokens */
    --mv-radius-s: var(--ha-border-radius-md, 8px);
    --mv-radius-m: var(--ha-border-radius-lg, 12px);
    --mv-radius-l: var(--ha-border-radius-xl, 16px);
    --mv-radius-card: var(--ha-card-border-radius, var(--ha-border-radius-lg, 12px));
    --mv-radius-pill: var(--ha-border-radius-pill, 9999px);

    /* Theme-safe Material 3 tonal surface ramp derived from public HA variables */
    --mv-surface-card: var(--ha-card-background, var(--card-background-color, #fff));
    --mv-surface-tonal: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 5%,
      var(--mv-surface-card)
    );
    --mv-surface-tonal-hover: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 10%,
      var(--mv-surface-card)
    );
    --mv-surface-recessed: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 8%,
      var(--mv-surface-card)
    );
    --mv-state-hover: color-mix(in oklab, var(--primary-text-color, #212121) 6%, transparent);
    --mv-state-pressed: color-mix(in oklab, var(--primary-text-color, #212121) 10%, transparent);
    --mv-active-fill: color-mix(
      in oklab,
      var(--primary-color, #03a9f4) 15%,
      var(--mv-surface-card)
    );
    --mv-active-fill-hover: color-mix(
      in oklab,
      var(--primary-color, #03a9f4) 22%,
      var(--mv-surface-card)
    );

    /* Backward-compatible surface & hover aliases */
    --mv-surface-subtle: var(--mv-surface-tonal);
    --mv-hover-bg: var(--mv-state-hover);

    /* Dividers, opaque floating overlay surfaces & WCAG 2.2 SC 1.4.11 >= 3.0:1 form borders */
    --mv-divider: var(--divider-color, rgba(127, 127, 127, 0.24));
    --mv-surface-overlay: var(
      --ha-dialog-surface-background,
      var(--primary-background-color, var(--secondary-background-color, var(--mv-surface-card)))
    );
    --mv-border-overlay: var(--ha-card-border-color, var(--mv-divider));
    --mv-border-strong: color-mix(
      in oklab,
      var(--mv-divider) 84%,
      var(--primary-text-color, #212121)
    );
    --mv-control-border: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 56%,
      var(--mv-surface-card)
    );

    /* HA fan theme hooks */
    --mv-fan-color: var(--state-fan-active-color, var(--primary-color, #03a9f4));
    --mv-fan-accent: color-mix(
      in oklab,
      var(--mv-fan-color) 60%,
      var(--primary-text-color, #212121)
    );
    --mv-fan-badge-bg: color-mix(in oklab, var(--mv-fan-color) 16%, var(--mv-surface-card));

    /* WCAG 2.2 AA accent & muted text tokens calibrated for HA default and custom themes */
    --mv-warn-accent: color-mix(
      in oklab,
      var(--warning-color, #ffa600) 56%,
      var(--primary-text-color, #212121)
    );
    --mv-error-accent: color-mix(
      in oklab,
      var(--error-color, #e53935) 70%,
      var(--primary-text-color, #212121)
    );
    --mv-error-ink: color-mix(
      in oklab,
      var(--error-color, #e53935) 58%,
      var(--primary-text-color, #212121)
    );
    --mv-primary-accent: color-mix(
      in srgb,
      var(--primary-color, #03a9f4) 68%,
      var(--primary-text-color, #212121)
    );
    --mv-primary-ink: color-mix(
      in oklab,
      var(--primary-color, #03a9f4) 28%,
      var(--primary-text-color, #212121)
    );
    --mv-focus-ring: 2px solid var(--mv-primary-accent);
    --mv-primary-fill: color-mix(
      in oklab,
      var(--primary-color, #03a9f4) 68%,
      var(--dark-primary-color, #014f86)
    );
    --mv-subtle-muted: color-mix(
      in oklab,
      var(--secondary-text-color, #727272) 15%,
      var(--primary-text-color, #212121)
    );

    /* Meltem semantic air-stream & HVAC accents */
    --mv-supply-color: var(--info-color, #0288d1);
    --mv-extract-color: #f57c00;
    --mv-outdoor-color: #26a69a;
    --mv-exhaust-color: #78909c;
    --mv-recovery-color: var(--success-color, #10b981);
    --mv-intensive-color: #e64a19;
    --mv-co2-color: #8b5cf6;
    --mv-voc-color: #db2777;

    /* Semantic tinted surface fills (14% semantic color into card surface) */
    --mv-tint-ok: color-mix(in oklab, var(--success-color, #10b981) 14%, var(--mv-surface-card));
    --mv-tint-info: color-mix(
      in oklab,
      var(--mv-supply-color, #0288d1) 14%,
      var(--mv-surface-card)
    );
    --mv-tint-warn: color-mix(in oklab, var(--warning-color, #ffa600) 14%, var(--mv-surface-card));
    --mv-tint-error: color-mix(in oklab, var(--error-color, #e53935) 14%, var(--mv-surface-card));
    --mv-tint-intensive: color-mix(
      in oklab,
      var(--mv-intensive-color, #e64a19) 14%,
      var(--mv-surface-card)
    );

    /* WCAG 2.2 AA graphical/icon mixes (>= 3.0:1 on card and tonal surfaces across themes) */
    --mv-supply-accent: color-mix(
      in oklab,
      var(--mv-supply-color, #0288d1) 66%,
      var(--primary-text-color, #212121)
    );
    --mv-extract-accent: color-mix(
      in oklab,
      var(--mv-extract-color, #f57c00) 60%,
      var(--primary-text-color, #212121)
    );
    --mv-intensive-accent: color-mix(
      in oklab,
      var(--mv-intensive-color, #e64a19) 78%,
      var(--primary-text-color, #212121)
    );
    --mv-outdoor-accent: color-mix(
      in oklab,
      var(--mv-outdoor-color, #26a69a) 66%,
      var(--primary-text-color, #212121)
    );
    --mv-exhaust-accent: color-mix(
      in oklab,
      var(--mv-exhaust-color, #78909c) 68%,
      var(--primary-text-color, #212121)
    );
    --mv-recovery-accent: color-mix(
      in oklab,
      var(--mv-recovery-color, #10b981) 62%,
      var(--primary-text-color, #212121)
    );
    --mv-co2-accent: color-mix(
      in oklab,
      var(--mv-co2-color, #8b5cf6) 72%,
      var(--primary-text-color, #212121)
    );
    --mv-voc-accent: color-mix(
      in oklab,
      var(--mv-voc-color, #db2777) 68%,
      var(--primary-text-color, #212121)
    );

    /* Solid Material 3 slider fills without black muddying */
    --mv-slider-fill-balanced: color-mix(
      in oklab,
      var(--primary-color, #03a9f4) 78%,
      var(--dark-primary-color, #01579b)
    );
    --mv-slider-fill-supply: color-mix(in oklab, var(--mv-supply-color, #0288d1) 80%, #014f86);
    --mv-slider-fill-extract: color-mix(in oklab, var(--mv-extract-color, #f57c00) 80%, #7f3300);
    --mv-slider-fill-intensive: var(--mv-intensive-color, #e64a19);

    /* Shared motion durations & easing curves */
    --mv-dur-fast: 120ms;
    --mv-dur-normal: 160ms;
    --mv-dur-slow: 220ms;
    --mv-dur-enter: 180ms;
    --mv-ease-standard: cubic-bezier(0.2, 0, 0, 1);
    --mv-ease-out: cubic-bezier(0, 0, 0.2, 1);
  }

  /* Guarantee 100% opaque overlay surfaces even on translucent Glassmorphism HA themes. */
  @supports (color: rgb(from white r g b / 1)) {
    :host {
      --mv-surface-overlay: rgb(
        from var(
          --ha-dialog-surface-background,
          color-mix(
            in oklab,
            var(--mv-surface-card) 92%,
            var(--primary-background-color, var(--secondary-background-color, var(--mv-surface-card)))
          )
        )
        r g b / 1
      );
    }
  }

  /* Gamut-safe OKLab lightness clamping keeps primary CTAs & slider fills WCAG-compliant on pastel or dark custom themes. */
  @supports (color: oklab(from white l a b)) {
    :host {
      --mv-primary-fill: oklab(
        from var(--primary-color, #03a9f4) clamp(0.53, l, 0.55) calc(a * 0.85) calc(b * 0.85)
      );
      --mv-slider-fill-balanced: oklab(
        from var(--primary-color, #03a9f4) clamp(0.55, l, 0.58) calc(a * 0.88) calc(b * 0.88)
      );
      --mv-slider-fill-supply: oklab(
        from var(--mv-supply-color, #0288d1) clamp(0.55, l, 0.58) calc(a * 0.88) calc(b * 0.88)
      );
      --mv-slider-fill-extract: oklab(
        from var(--mv-extract-color, #f57c00) clamp(0.57, l, 0.6) calc(a * 0.9) calc(b * 0.9)
      );
    }
  }

  @keyframes mv-panel-in {
    from {
      opacity: 0.25;
      transform: translateY(-4px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  /* Elevate active card above grid siblings so non-popover overlays never clip under neighbors. */
  :host(:hover),
  :host(:focus-within) {
    position: relative;
    z-index: 20;
  }

  /* Zero-specificity baseline alignment & sizing for Material Design Icons across all cards. */
  :where(ha-icon) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 18px);
    height: var(--mdc-icon-size, 18px);
    line-height: 1;
    flex-shrink: 0;
  }

  /* Low-specificity RTL mirroring for directional icons without overriding rotated open chevrons. */
  :host(:dir(rtl))
    :where(
      ha-icon:is(
        [icon="mdi:open-in-new"],
        [icon="mdi:arrow-right-circle-outline"],
        [icon="mdi:arrow-left-circle-outline"],
        [icon="mdi:arrow-right"],
        [icon="mdi:arrow-left"],
        [icon="mdi:chevron-right"],
        [icon="mdi:chevron-left"],
        [icon="mdi:undo-variant"]
      ):not(.is-open)
    ) {
    transform: scaleX(-1);
  }

  :focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: 2px;
  }

  .mv-sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
  }

  /* Dedicated block-level truncation primitive so ellipsis never fails on inline-flex wrappers. */
  .mv-truncate {
    display: block;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @media (forced-colors: active) {
    :focus-visible {
      outline: 2px solid Highlight;
    }
  }
`,Pt=b`
  .mv-alert-stack {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  /* Keep persistent live-region stacks mounted while occupying 0px when empty. */
  .mv-alert-stack.is-empty {
    height: 0;
    overflow: hidden;
    margin-block-end: calc(-1 * var(--mv-stack-gap, 12px));
    pointer-events: none;
  }

  .mv-alert-row {
    box-sizing: border-box;
    --mv-alert-color: var(--info-color, #0288d1);
    display: flex;
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 8px;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    border: 1px solid color-mix(in oklab, var(--mv-alert-color) 40%, transparent);
    border-inline-start: 3px solid var(--mv-alert-icon-color, var(--mv-alert-color));
    background: color-mix(in oklab, var(--mv-alert-color) 11%, transparent);
    color: var(--primary-text-color, #212121);
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
  }

  button.mv-alert-row {
    appearance: none;
    width: 100%;
    margin: 0;
    font-family: inherit;
    text-align: start;
    cursor: pointer;
    transition:
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  button.mv-alert-row:hover:not(:disabled) {
    background: color-mix(in oklab, var(--mv-alert-color) 17%, transparent);
    border-block-color: color-mix(in oklab, var(--mv-alert-color) 65%, transparent);
    border-inline-end-color: color-mix(in oklab, var(--mv-alert-color) 65%, transparent);
  }

  button.mv-alert-row:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mv-alert-row.sev-error {
    --mv-alert-color: var(--error-color, #e53935);
    --mv-alert-icon-color: var(--mv-error-accent);
  }

  .mv-alert-row.sev-warning {
    --mv-alert-color: var(--warning-color, #ffa600);
    --mv-alert-icon-color: var(--mv-warn-accent);
  }

  .mv-alert-row.sev-info {
    --mv-alert-color: var(--info-color, #0288d1);
    --mv-alert-icon-color: var(--mv-supply-accent);
  }

  .mv-alert-row-icon {
    --mdc-icon-size: 17px;
    color: var(--mv-alert-icon-color, var(--mv-alert-color));
    margin-block-start: 1px;
  }

  .mv-alert-row-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1 1 140px;
  }

  .mv-alert-row-title {
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .mv-alert-row-detail {
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  @media (forced-colors: active) {
    .mv-alert-row {
      border-color: CanvasText;
    }

    button.mv-alert-row {
      border-color: ButtonBorder;
    }

    button.mv-alert-row:disabled {
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    button.mv-alert-row {
      transition: none;
    }
  }
`,Ut=b`
  ha-card {
    display: block;
    box-sizing: border-box;
    container-type: inline-size;
    position: relative;
    overflow: visible;
    padding: var(--mv-card-pad, 16px);
    color: var(--primary-text-color, #212121);
    background: var(--mv-surface-card);
  }

  :host([data-mv-embedded]) ha-card {
    padding: 0;
    background: transparent;
    border: none;
    box-shadow: none;
    --ha-card-border-width: 0px;
    --ha-card-box-shadow: none;
  }

  .mv-live-region.is-empty {
    height: 0;
    overflow: hidden;
    pointer-events: none;
  }

  .mv-stack > .mv-live-region.is-empty:not(:only-child) {
    margin-block-end: calc(-1 * var(--mv-stack-gap, 12px));
  }

  .mv-stack {
    display: flex;
    flex-direction: column;
    gap: var(--mv-stack-gap, 12px);
  }

  .mv-drill-icon {
    --mdc-icon-size: 12px;
    color: var(--mv-subtle-muted);
    opacity: 1;
    transition: color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-card-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    min-height: var(--mv-badge-size, 36px);
    margin-block-end: var(--mv-space-3, 12px);
    padding-block-end: 10px;
    border-block-end: 1px solid var(--mv-divider);
  }

  .mv-card-header-start {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    min-width: 0;
    flex: 1 1 auto;
  }

  /* Circular 36x36px tinted Material 3 icon badge */
  .mv-icon-badge {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mv-badge-size, 36px);
    height: var(--mv-badge-size, 36px);
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--mv-active-fill);
    color: var(--mv-primary-accent);
    --mdc-icon-size: 20px;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-icon-badge ha-icon {
    color: currentColor;
  }

  .mv-icon-badge.is-fan {
    background: var(--mv-fan-badge-bg);
    color: var(--mv-fan-accent);
  }

  .mv-icon-badge.is-ok {
    background: var(--mv-tint-ok);
    color: var(--mv-recovery-accent);
  }

  .mv-icon-badge.is-info {
    background: var(--mv-tint-info);
    color: var(--mv-supply-accent);
  }

  .mv-icon-badge.is-warn {
    background: var(--mv-tint-warn);
    color: var(--mv-warn-accent);
  }

  .mv-icon-badge.is-error {
    background: var(--mv-tint-error);
    color: var(--mv-error-accent);
  }

  .mv-icon-badge.is-intensive {
    background: var(--mv-tint-intensive);
    color: var(--mv-intensive-accent);
  }

  .mv-icon-badge.is-off {
    background: var(--mv-surface-tonal);
    color: var(--mv-subtle-muted);
  }

  .mv-card-title {
    margin: 0;
    font-size: var(--mv-card-title-size, 1.125rem);
    font-weight: 600;
    line-height: var(--mv-lh-tight, 1.28);
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px;
    color: var(--primary-text-color, #212121);
    min-width: 0;
    max-width: 100%;
    overflow-wrap: anywhere;
  }

  .mv-card-title ha-icon {
    --mdc-icon-size: 20px;
    color: var(--mv-primary-accent);
  }

  .mv-skeleton {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .mv-skel-box {
    height: 16px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-tonal);
    animation: mv-pulse 1.5s ease-in-out infinite;
  }

  @keyframes mv-pulse {
    0%,
    100% {
      opacity: 0.55;
    }
    50% {
      opacity: 1;
    }
  }

  .mv-pending-pulse {
    animation: mv-pulse 1.4s ease-in-out infinite;
  }

  .mv-pending-pulse.is-paused {
    animation-play-state: paused;
  }

  @keyframes mv-confirm-in {
    from {
      opacity: 0;
      transform: scale(0.94);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }

  .mv-confirm-enter {
    animation: mv-confirm-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  .mv-empty-state {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .mv-empty-state ha-icon {
    --mdc-icon-size: 18px;
  }

  .mv-error-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-tint-error);
    border: 1px solid color-mix(in oklab, var(--error-color, #e53935) 40%, transparent);
    border-inline-start: 3px solid var(--mv-error-accent);
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color, #212121);
  }

  .mv-error-msg {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    flex: 1 1 160px;
    overflow-wrap: anywhere;
  }

  .mv-error-msg ha-icon {
    --mdc-icon-size: 18px;
    color: var(--mv-error-accent);
  }

  .mv-retry-btn {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    margin: 0;
    padding: 5px 12px;
    min-height: 32px;
    border-radius: var(--mv-radius-pill);
    border: none;
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
    flex-shrink: 0;
    --mdc-icon-size: 15px;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-retry-btn:hover:not(:disabled) {
    background: var(--mv-surface-tonal-hover);
    color: var(--primary-text-color, #212121);
  }

  .mv-retry-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  @supports (text-box: trim-both cap alphabetic) {
    :where(.mv-retry-btn) > span:where(:not(.mv-sr-only):not(.mv-chip-truncate):not(.mv-truncate)) {
      text-box: trim-both cap alphabetic;
    }
  }

  @media (pointer: coarse) {
    .mv-retry-btn {
      min-height: 40px;
    }
  }

  @media (forced-colors: active) {
    ha-card {
      border: 1px solid CanvasText;
    }

    .mv-icon-badge,
    .mv-skel-box {
      border: 1px solid CanvasText;
    }

    .mv-error-box {
      border-color: CanvasText;
    }

    .mv-retry-btn {
      border: 1px solid ButtonBorder;
    }

    .mv-retry-btn:disabled {
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-skel-box,
    .mv-pending-pulse,
    .mv-confirm-enter {
      animation: none;
    }
    .mv-drill-icon,
    .mv-icon-badge,
    .mv-retry-btn {
      transition: none;
    }
  }
`,Kt=b`
  .mv-btn-primary {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 36px;
    margin: 0;
    padding: 7px 16px;
    border-radius: var(--mv-radius-pill);
    border: none;
    background: var(--mv-primary-fill);
    color: var(--text-primary-color, #fff);
    box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--primary-text-color, #fff) 18%, transparent);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.2;
    vertical-align: middle;
    cursor: pointer;
    --mdc-icon-size: 17px;
    transition:
      filter var(--mv-dur-normal) var(--mv-ease-standard),
      opacity var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-btn-primary ha-icon {
    color: currentColor;
  }

  .mv-btn-primary:hover:not(:disabled) {
    filter: brightness(0.92);
  }

  .mv-btn-tonal {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 36px;
    margin: 0;
    padding: 7px 14px;
    border-radius: var(--mv-radius-pill);
    border: none;
    background: var(--mv-active-fill);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.2;
    vertical-align: middle;
    cursor: pointer;
    --mdc-icon-size: 17px;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-btn-tonal ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-btn-tonal:hover:not(:disabled) {
    background: var(--mv-active-fill-hover);
  }

  .mv-btn-tonal.is-active,
  .mv-btn-tonal[aria-pressed="true"] {
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-btn-secondary {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 32px;
    margin: 0;
    padding: 6px 12px;
    border-radius: var(--mv-radius-pill);
    border: none;
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.2;
    vertical-align: middle;
    cursor: pointer;
    --mdc-icon-size: 15px;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  a.mv-btn-secondary {
    text-decoration: none;
  }

  /* Keep zero-specificity :where() so card-local active/danger modifiers preserve their colors on hover. */
  .mv-btn-secondary:hover:where(:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
    color: var(--primary-text-color, #212121);
  }

  .mv-btn-secondary.is-active,
  .mv-btn-secondary[aria-pressed="true"] {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-btn-secondary.is-active:hover:where(:not(:disabled)),
  .mv-btn-secondary[aria-pressed="true"]:hover:where(:not(:disabled)) {
    background: var(--mv-active-fill-hover);
  }

  .mv-icon-btn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    width: 36px;
    height: 36px;
    margin: 0;
    padding: 0;
    border-radius: 50%;
    border: none;
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    vertical-align: middle;
    cursor: pointer;
    flex-shrink: 0;
    --mdc-icon-size: 18px;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-icon-btn:hover:where(:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
    color: var(--primary-text-color, #212121);
  }

  .mv-icon-btn.is-active,
  .mv-icon-btn[aria-pressed="true"] {
    background: var(--mv-active-fill);
    color: var(--mv-primary-accent);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-icon-btn.is-active:hover:where(:not(:disabled)),
  .mv-icon-btn[aria-pressed="true"]:hover:where(:not(:disabled)) {
    background: var(--mv-active-fill-hover);
  }

  .mv-btn-secondary.is-danger {
    background: var(--mv-tint-error);
    box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--error-color, #e53935) 55%, transparent);
  }

  .mv-btn-secondary.is-danger:hover:where(:not(:disabled)) {
    background: color-mix(in oklab, var(--error-color, #e53935) 20%, var(--mv-surface-card));
    color: var(--primary-text-color, #212121);
  }

  .mv-btn-primary:disabled,
  .mv-btn-tonal:disabled,
  .mv-btn-secondary:disabled,
  .mv-icon-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  @supports (text-box: trim-both cap alphabetic) {
    :where(.mv-btn-primary, .mv-btn-tonal, .mv-btn-secondary)
      > span:where(:not(.mv-sr-only):not(.mv-chip-truncate):not(.mv-truncate)) {
      text-box: trim-both cap alphabetic;
    }
  }

  @media (pointer: coarse) {
    .mv-btn-primary,
    .mv-btn-tonal,
    .mv-btn-secondary {
      min-height: 40px;
    }
    .mv-icon-btn {
      width: 40px;
      height: 40px;
    }
  }

  @media (forced-colors: active) {
    .mv-btn-primary,
    .mv-btn-tonal,
    .mv-btn-secondary,
    .mv-icon-btn {
      border: 1px solid ButtonBorder;
    }

    .mv-btn-primary {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
      box-shadow: none;
    }

    .mv-btn-primary ha-icon {
      color: HighlightText;
    }

    button.mv-btn-tonal.is-active,
    button.mv-btn-tonal[aria-pressed="true"],
    button.mv-btn-secondary.is-active,
    button.mv-btn-secondary[aria-pressed="true"],
    button.mv-icon-btn.is-active,
    button.mv-icon-btn[aria-pressed="true"] {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
      box-shadow: none;
    }

    button.mv-btn-tonal.is-active ha-icon,
    button.mv-btn-tonal[aria-pressed="true"] ha-icon,
    button.mv-btn-secondary.is-active ha-icon,
    button.mv-btn-secondary[aria-pressed="true"] ha-icon,
    button.mv-icon-btn.is-active ha-icon,
    button.mv-icon-btn[aria-pressed="true"] ha-icon {
      color: HighlightText;
    }

    .mv-btn-primary:disabled,
    button.mv-btn-tonal:disabled,
    button.mv-btn-secondary:disabled,
    button.mv-icon-btn:disabled,
    .mv-btn-tonal:disabled,
    .mv-btn-secondary:disabled,
    .mv-icon-btn:disabled {
      forced-color-adjust: auto;
      background: ButtonFace;
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }

    .mv-btn-primary:disabled ha-icon,
    button.mv-btn-tonal:disabled ha-icon,
    button.mv-btn-secondary:disabled ha-icon,
    button.mv-icon-btn:disabled ha-icon {
      color: GrayText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-btn-primary,
    .mv-btn-tonal,
    .mv-btn-secondary,
    .mv-icon-btn {
      transition: none;
    }
  }
`,Vt=b`
  .mv-divider-list {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
  }

  .mv-divider-item {
    box-sizing: border-box;
    min-width: 0;
    padding: 10px 0;
    border-block-start: 1px solid var(--mv-divider);
    background: transparent;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-divider-item:first-child {
    border-block-start: none;
    padding-block-start: 4px;
  }

  .mv-divider-item.is-warn,
  .mv-divider-item.is-error {
    padding-block-start: 10px;
    padding-inline: 8px;
    margin-inline: -8px;
    border-radius: var(--mv-radius-s);
  }

  .mv-divider-item.is-warn {
    background: var(--mv-tint-warn);
  }

  .mv-divider-item.is-error {
    background: var(--mv-tint-error);
  }

  @media (forced-colors: active) {
    .mv-divider-item {
      border-block-start-color: CanvasText;
    }

    .mv-divider-item.is-warn,
    .mv-divider-item.is-error {
      border: 1px solid CanvasText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-divider-item {
      transition: none;
    }
  }
`,Wt=b`
  .mv-confirm-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 10px;
    min-width: 0;
    padding: 9px 11px;
    border-radius: var(--mv-radius-m);
    border: none;
    background: var(--mv-active-fill);
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color, #212121);
    overflow-wrap: break-word;
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  .mv-confirm-bar.is-warn {
    background: var(--mv-tint-warn);
  }

  .mv-confirm-bar.is-danger {
    border-inline-start: 3px solid var(--mv-error-accent);
    background: var(--mv-tint-error);
  }

  .mv-confirm-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    max-width: 100%;
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  /* Lift tonal buttons off the blue confirm bar so their pill outline stays distinct in Light & Dark. */
  .mv-confirm-bar .mv-btn-tonal {
    background: var(--mv-surface-card);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-confirm-bar .mv-btn-tonal:hover:where(:not(:disabled)) {
    background: var(--mv-active-fill-hover);
  }

  @media (forced-colors: active) {
    .mv-confirm-bar {
      border: 1px solid CanvasText;
    }

    .mv-confirm-bar .mv-btn-tonal {
      border: 1px solid ButtonBorder;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-confirm-bar {
      animation: none;
    }
  }
`,jt=b`
  .mv-chip {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 26px;
    margin: 0;
    padding: 4px 10px;
    border-radius: var(--mv-radius-pill);
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    vertical-align: middle;
    color: var(--primary-text-color, #212121);
    background: var(--mv-surface-tonal);
    border: none;
    --mdc-icon-size: 14px;
    max-width: 100%;
  }

  .mv-chip.is-compact {
    min-height: 22px;
    padding: 2px 8px;
  }

  .mv-chip.is-muted {
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .mv-chip-truncate {
    display: block;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-chip ha-icon {
    color: var(--mv-subtle-muted);
  }

  button.mv-chip {
    appearance: none;
    min-width: 24px;
    font-family: inherit;
    cursor: pointer;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard);
  }

  button.mv-chip:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  /* WCAG 2.5.8 >= 24px interactive target floor for clickable compact chips. */
  button.mv-chip.is-compact {
    min-height: 24px;
  }

  /* Declared before semantic modifiers at equal specificity so toned chips keep their status colors on hover. */
  .mv-chip:hover:where(button:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  .mv-chip.is-active {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-chip.is-active ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-chip.is-active:hover:where(button:not(:disabled)) {
    background: var(--mv-active-fill-hover);
  }

  .mv-chip.is-ok {
    background: var(--mv-tint-ok);
  }

  .mv-chip.is-ok ha-icon,
  .mv-chip.is-subtle ha-icon {
    color: var(--mv-recovery-accent);
  }

  .mv-chip.is-warn {
    background: var(--mv-tint-warn);
  }

  .mv-chip.is-warn ha-icon {
    color: var(--mv-warn-accent);
  }

  .mv-chip.is-error {
    background: var(--mv-tint-error);
  }

  .mv-chip.is-error ha-icon {
    color: var(--mv-error-accent);
  }

  .mv-chip.is-info {
    background: var(--mv-tint-info);
  }

  .mv-chip.is-info ha-icon {
    color: var(--mv-supply-accent);
  }

  .mv-chip.is-intensive {
    background: var(--mv-tint-intensive);
  }

  .mv-chip.is-intensive ha-icon {
    color: var(--mv-intensive-accent);
  }

  .mv-chip.has-tip {
    gap: 4px;
    padding-block: 1px;
    padding-inline: 10px 5px;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-chip.has-tip.is-compact {
    gap: 3px;
    padding-block: 0;
    padding-inline: 8px 4px;
  }

  .mv-chip.has-tip.is-interactive {
    gap: 0;
    padding-block: 0;
    padding-inline: 0 5px;
  }

  .mv-chip.has-tip.is-compact.is-interactive {
    padding-inline: 0 4px;
  }

  .mv-chip-main {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 24px;
    min-height: 26px;
    margin: 0;
    padding-block: 4px;
    padding-inline: 10px 4px;
    border: none;
    border-radius: var(--mv-radius-pill);
    background: transparent;
    color: inherit;
    font: inherit;
    line-height: inherit;
    cursor: pointer;
  }

  .mv-chip.is-compact .mv-chip-main {
    min-height: 24px;
    padding-block: 2px;
    padding-inline: 8px 3px;
  }

  .mv-chip-main:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mv-chip-tip {
    flex-shrink: 0;
    --mv-tip-size: 17px;
    --mv-tip-border: color-mix(in oklab, var(--primary-text-color, #212121) 52%, transparent);
    --mv-tip-bg: color-mix(in oklab, var(--primary-text-color, #212121) 6%, transparent);
    --mv-tip-color: var(--primary-text-color, #212121);
  }

  /* Unified whole-pill hover background (including area around embedded ? tooltip). */
  .mv-chip.has-tip.is-interactive:hover:not(:has(.mv-chip-main:disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  .mv-chip.has-tip.is-interactive.is-active:hover:not(:has(.mv-chip-main:disabled)) {
    background: var(--mv-active-fill-hover);
  }

  .mv-chip.has-tip.is-interactive.is-ok:hover:not(:has(.mv-chip-main:disabled)) {
    background: color-mix(in oklab, var(--success-color, #10b981) 22%, var(--mv-surface-card));
  }

  .mv-chip.has-tip.is-interactive.is-warn:hover:not(:has(.mv-chip-main:disabled)) {
    background: color-mix(in oklab, var(--warning-color, #ffa600) 22%, var(--mv-surface-card));
  }

  .mv-chip.has-tip.is-interactive.is-error:hover:not(:has(.mv-chip-main:disabled)) {
    background: color-mix(in oklab, var(--error-color, #e53935) 22%, var(--mv-surface-card));
  }

  .mv-chip.has-tip.is-interactive.is-info:hover:not(:has(.mv-chip-main:disabled)) {
    background: color-mix(in oklab, var(--mv-supply-color, #0288d1) 22%, var(--mv-surface-card));
  }

  .mv-chip.has-tip.is-interactive.is-intensive:hover:not(:has(.mv-chip-main:disabled)) {
    background: color-mix(
      in oklab,
      var(--mv-intensive-color, #e64a19) 22%,
      var(--mv-surface-card)
    );
  }

  @supports (text-box: trim-both cap alphabetic) {
    :where(.mv-chip, .mv-chip-main)
      > span:where(:not(.mv-sr-only):not(.mv-chip-truncate):not(.mv-truncate)) {
      text-box: trim-both cap alphabetic;
    }
  }

  @media (forced-colors: active) {
    .mv-chip {
      border: 1px solid CanvasText;
    }

    button.mv-chip,
    .mv-chip.has-tip.is-interactive {
      border-color: ButtonBorder;
    }

    .mv-chip.is-active {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
      box-shadow: none;
    }

    .mv-chip.is-active ha-icon {
      color: HighlightText;
    }

    button.mv-chip:disabled,
    .mv-chip-main:disabled {
      forced-color-adjust: auto;
      background: ButtonFace;
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }

    button.mv-chip:disabled ha-icon,
    .mv-chip-main:disabled ha-icon {
      color: GrayText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    button.mv-chip,
    .mv-chip.has-tip {
      transition: none;
    }
  }
`,Gt=b`
  .mv-kpi-grid {
    display: grid;
    grid-template-columns: repeat(var(--mv-kpi-cols, 2), minmax(0, 1fr));
    gap: 8px;
  }

  .mv-kpi-tile {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    align-items: stretch;
    gap: 3px;
    min-width: 0;
    margin: 0;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    border: none;
    background: var(--mv-kpi-bg, var(--mv-surface-tonal));
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-s);
    line-height: 1.25;
    text-align: start;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  button.mv-kpi-tile {
    cursor: pointer;
  }

  button.mv-kpi-tile:disabled {
    cursor: default;
  }

  /* Declared before .is-warn/.is-error at equal specificity so warning/error tiles keep their status colors on hover. */
  .mv-kpi-tile:hover:where(button:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  .mv-kpi-tile.is-warn {
    background: var(--mv-tint-warn);
  }

  .mv-kpi-tile.is-error {
    background: var(--mv-tint-error);
  }

  .mv-kpi-val {
    font-size: var(--mv-font-l);
    font-weight: 700;
    line-height: 1.25;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
  }

  @media (forced-colors: active) {
    .mv-kpi-tile {
      border: 1px solid CanvasText;
    }

    button.mv-kpi-tile {
      border-color: ButtonBorder;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-kpi-tile {
      transition: none;
    }
  }
`;var Ft=b`
  .mv-cross-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 10px;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    border: 1px solid color-mix(in oklab, var(--mv-supply-color) 42%, transparent);
    background: var(--mv-tint-info);
    color: var(--primary-text-color, #212121);
  }

  .mv-cross-banner-info {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    min-width: 0;
    flex: 1 1 200px;
  }

  .mv-cross-banner-info ha-icon {
    --mdc-icon-size: 19px;
    color: var(--mv-supply-accent);
    margin-block-start: 1px;
  }

  .mv-cross-banner-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .mv-cross-banner-title {
    font-size: var(--mv-font-m);
    font-weight: 700;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .mv-cross-banner-flow {
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  /* Lift tonal buttons off the tinted banner so their pill silhouette stays >= 3:1 in Light & Dark. */
  .mv-cross-banner .mv-btn-tonal {
    background: var(--mv-surface-card);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-cross-banner .mv-btn-tonal:hover:where(:not(:disabled)) {
    background: var(--mv-active-fill-hover);
  }

  @media (forced-colors: active) {
    .mv-cross-banner {
      border: 1px solid CanvasText;
    }

    .mv-cross-banner .mv-btn-tonal {
      border: 1px solid ButtonBorder;
    }
  }
`,Yt=b`
  .mv-ext-link {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    min-width: 24px;
    min-height: 24px;
    max-width: 100%;
    padding: 2px 3px;
    border-radius: var(--mv-radius-s);
    color: inherit;
    font-size: var(--mv-font-s);
    line-height: 1.25;
    white-space: nowrap;
    text-decoration: underline dotted;
    text-underline-offset: 2px;
    transition: color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .mv-ext-link > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mv-ext-link:hover,
  .mv-ext-link:focus-visible {
    color: var(--mv-primary-ink);
    text-decoration: underline solid;
  }

  .mv-ext-link:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: 1px;
  }

  .mv-ext-link-icon {
    --mdc-icon-size: 12px;
    color: currentColor;
    opacity: 0.82;
    transition:
      opacity var(--mv-dur-fast) var(--mv-ease-standard),
      color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .mv-ext-link:hover .mv-ext-link-icon,
  .mv-ext-link:focus-visible .mv-ext-link-icon {
    color: var(--mv-primary-accent);
    opacity: 1;
  }

  @media (forced-colors: active) {
    .mv-ext-link {
      color: LinkText;
    }

    .mv-ext-link-icon {
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-ext-link,
    .mv-ext-link-icon {
      transition: none;
    }
  }
`,qt=b`
  .mv-coupling-bracket {
    appearance: none;
    position: relative;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    align-self: stretch;
    width: 28px;
    min-width: 24px;
    min-height: 66px;
    margin: 0;
    padding: 0;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--mv-subtle-muted);
    cursor: pointer;
    flex-shrink: 0;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      opacity var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-coupling-bracket:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mv-coupling-bracket.is-locked {
    opacity: 0.65;
    cursor: not-allowed;
  }

  .mv-coupling-bracket:hover:where(:not(:disabled):not(.is-locked)) {
    background: var(--mv-state-hover);
  }

  .mv-coupling-bracket-svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    overflow: visible;
  }

  :host(:dir(rtl)) .mv-coupling-bracket-svg {
    transform: scaleX(-1);
  }

  .mv-coupling-arm {
    fill: none;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition:
      stroke var(--mv-dur-normal) var(--mv-ease-standard),
      opacity var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-coupling-arm.is-linked {
    stroke: var(--mv-primary-accent);
  }

  .mv-coupling-arm.is-supply {
    stroke: var(--mv-supply-accent);
    stroke-opacity: 0.72;
    stroke-width: 1.8;
    stroke-dasharray: 2.5 2.5;
  }

  .mv-coupling-arm.is-extract {
    stroke: var(--mv-extract-accent);
    stroke-opacity: 0.72;
    stroke-width: 1.8;
    stroke-dasharray: 2.5 2.5;
  }

  .mv-coupling-bracket-node {
    position: relative;
    z-index: 1;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border-radius: var(--mv-radius-pill);
    border: 1.5px solid var(--mv-control-border);
    background: var(--mv-surface-tonal);
    color: var(--mv-subtle-muted);
    --mdc-icon-size: 14px;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard),
      transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-coupling-bracket.is-linked .mv-coupling-bracket-node {
    background: var(--mv-active-fill);
    border-color: var(--mv-primary-accent);
    color: var(--mv-primary-accent);
  }

  .mv-coupling-bracket:hover:where(:not(:disabled):not(.is-locked)) .mv-coupling-bracket-node {
    background: var(--mv-surface-tonal-hover);
    border-color: var(--mv-primary-accent);
    color: var(--primary-text-color, #212121);
    transform: scale(1.06);
  }

  .mv-coupling-bracket.is-linked:hover:where(:not(:disabled):not(.is-locked))
    .mv-coupling-bracket-node {
    background: var(--mv-active-fill-hover);
    color: var(--mv-primary-accent);
  }

  @media (pointer: coarse) {
    .mv-coupling-bracket {
      width: 34px;
      min-height: 80px;
    }

    .mv-coupling-bracket-node {
      width: 28px;
      height: 28px;
      --mdc-icon-size: 16px;
    }
  }

  @media (forced-colors: active) {
    .mv-coupling-arm {
      stroke: CanvasText;
      stroke-opacity: 1;
    }

    .mv-coupling-arm.is-linked {
      stroke: Highlight;
    }

    .mv-coupling-bracket-node {
      border-color: ButtonBorder;
      background: ButtonFace;
      color: ButtonText;
    }

    .mv-coupling-bracket.is-linked .mv-coupling-bracket-node {
      forced-color-adjust: none;
      background: Highlight;
      border-color: Highlight;
      color: HighlightText;
      box-shadow: none;
    }

    .mv-coupling-bracket:disabled,
    .mv-coupling-bracket.is-locked {
      opacity: 1;
    }

    .mv-coupling-bracket:disabled .mv-coupling-bracket-node,
    .mv-coupling-bracket.is-locked .mv-coupling-bracket-node {
      forced-color-adjust: auto;
      background: ButtonFace;
      border-color: GrayText;
      color: GrayText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-coupling-bracket,
    .mv-coupling-arm,
    .mv-coupling-bracket-node {
      transition: none;
    }

    .mv-coupling-bracket:hover:where(:not(:disabled):not(.is-locked)) .mv-coupling-bracket-node {
      transform: none;
    }
  }
`;var ie=["en","de"],x={en:{retry:"Retry",cancel:"Cancel",close:"Close",loading:"Loading\u2026",initializing:"Initializing\u2026",initializing_detail:"Reading initial unit data after restart\u2026",unavailable:"Unavailable",unknown:"Unknown",open_details:"Open details",no_units:"No Meltem units configured.",unit_not_found:"Meltem unit not found.",m3h_unit:"m\xB3/h",supply:"Supply",extract:"Extract",balanced:"Balanced",pending:"Sending\u2026",confirmed:"Confirmed",mismatch:"Readback mismatch",unconfirmed:"Unconfirmed",unverifiable:"Not verifiable during intensive",failed:"Command failed",airflow:"Airflow",temperature:"Temperature",outdoor_air:"Outdoor",exhaust:"Exhaust",room:"Room",humidity:"Humidity",co2:"CO\u2082",voc:"VOC",hrv:"HRV",mode_manual:"Manual",mode_off:"Off",mode_automatic:"Auto",mode_unbalanced:"Unbalanced",mode_interval:"Interval",mode_temperature_program:"Temp. program",mode_night_ventilation:"Night ventilation",external_override:"External override",intensive:"Intensive",preset_low:"Low",preset_medium:"Medium",preset_high:"High",quick_mode:"Quick mode",sensor_control:"Sensor control",operation_mode:"Operating mode",time_program:"Weekly schedule",syncing:"Syncing\u2026",unsynced:"Not synced",day_mon:"Mon",day_tue:"Tue",day_wed:"Wed",day_thu:"Thu",day_fri:"Fri",day_sat:"Sat",day_sun:"Sun",day_mon_full:"Monday",day_tue_full:"Tuesday",day_wed_full:"Wednesday",day_thu_full:"Thursday",day_fri_full:"Friday",day_sat_full:"Saturday",day_sun_full:"Sunday",active:"Active",waiting:"Waiting",gateway_offline:"Gateway offline",outdoor_temp_chip:"Outdoor {temp}",open_room:"Open room view: {unit}",rooms_count:"{count} rooms",rooms_count_one:"1 room",dehumidify_possible:"Drying possible",dehumidify_tooltip_yes:"Supply air ({supply} g/m\xB3) is drier than room air ({extract} g/m\xB3).",dehumidify_tooltip_no:"Supply air ({supply} g/m\xB3) carries at least as much moisture as room air ({extract} g/m\xB3).",hrv_spread_small:"Indoor\u2013outdoor temperature spread is below 2 \xB0C \u2014 too small for a reliable efficiency ratio.",filter_days:"Filter: {days} d",balance_delta:"Balance {delta}",heat_recovery:"Heat recovery",recovered_heat:"Recovered heat",heat_loss:"Heat loss",temp_gain:"Temp. gain (\u0394T)",temp_cooling:"Cooling (\u0394T)",error_partial_write:"{unit} failed ({reason}). Already updated: {updated_units}.",cross_vent_active:"Cross-ventilation active",cross_vent_flow:"{supply_units} ({supply_flow} m\xB3/h) \u2192 {extract_units} ({extract_flow} m\xB3/h)",toast_sensor_sent:"Sensor control sent to all units",toast_sensor_sent_partial:"Sensor control sent to {count}/{total} units",toast_sensor_already_active:"Sensor control is already active",toast_sensor_mixed:"Sent sensor control ({sensor_count}) and balanced {value} m\xB3/h ({plain_count} without sensors)",field_external_input_level:"Trigger level",field_external_input_on_delay:"On delay",field_external_input_run_on:"Run-on time",opens_in_new_tab:"opens in a new tab",gateway_hw_fw:"FW {version}",gateway_hw_fw_dated:"FW {version} ({date})",clock_synced:"Clock synced",clock_no_ntp:"No NTP",clock_tz_mismatch:"Timezone mismatch",clock_drift:"Clock drift",unit_address:"#{slave}",cancelling:"Cancelling\u2026",copy_result_with_warnings:"Copied to {count} rooms with adjustments ({details})",copy_result_with_warnings_one:"Copied to 1 room with adjustments ({details})",copy_result_aborted:"Copy stopped early \u2014 {aborted} of {total} rooms aborted",copy_result_aborted_one:"Copy stopped early \u2014 1 of {total} rooms aborted",copy_detail_clamped:"{count} clamped",copy_detail_unsupported:"{count} unsupported",copy_detail_skipped:"{count} skipped",copy_detail_warnings:"{count} warnings",copy_detail_warnings_one:"1 warning"},de:{retry:"Erneut versuchen",cancel:"Abbrechen",close:"Schlie\xDFen",loading:"Wird geladen\u2026",initializing:"Initialisiert\u2026",initializing_detail:"Erste Ger\xE4tedaten werden nach dem Neustart eingelesen\u2026",unavailable:"Nicht verf\xFCgbar",unknown:"Unbekannt",open_details:"Details \xF6ffnen",no_units:"Keine Meltem-Ger\xE4te eingerichtet.",unit_not_found:"Meltem-Ger\xE4t nicht gefunden.",m3h_unit:"m\xB3/h",supply:"Zuluft",extract:"Abluft",balanced:"Ausgeglichen",pending:"Wird gesendet\u2026",confirmed:"Best\xE4tigt",mismatch:"Abweichende R\xFCckmeldung",unconfirmed:"Unbest\xE4tigt",unverifiable:"Bei Intensiv nicht pr\xFCfbar",failed:"Befehl fehlgeschlagen",airflow:"Luftstrom",temperature:"Temperatur",outdoor_air:"Au\xDFenluft",exhaust:"Fortluft",room:"Raum",humidity:"Feuchte",co2:"CO\u2082",voc:"VOC",hrv:"WRG",mode_manual:"Manuell",mode_off:"Aus",mode_automatic:"Auto",mode_unbalanced:"Unbalanciert",mode_interval:"Intervall",mode_temperature_program:"Temp.-Programm",mode_night_ventilation:"Nachtl\xFCftung",external_override:"Externe Steuerung",intensive:"Intensiv",preset_low:"Niedrig",preset_medium:"Mittel",preset_high:"Hoch",quick_mode:"Schnellmodus",sensor_control:"Sensorregelung",operation_mode:"Betriebsart",time_program:"Wochenzeitprogramm",syncing:"Wird synchronisiert\u2026",unsynced:"Nicht synchronisiert",day_mon:"Mo",day_tue:"Di",day_wed:"Mi",day_thu:"Do",day_fri:"Fr",day_sat:"Sa",day_sun:"So",day_mon_full:"Montag",day_tue_full:"Dienstag",day_wed_full:"Mittwoch",day_thu_full:"Donnerstag",day_fri_full:"Freitag",day_sat_full:"Samstag",day_sun_full:"Sonntag",active:"Aktiv",waiting:"Wartet",gateway_offline:"Gateway getrennt",outdoor_temp_chip:"Au\xDFen {temp}",open_room:"Raumansicht \xF6ffnen: {unit}",rooms_count:"{count} R\xE4ume",rooms_count_one:"1 Raum",dehumidify_possible:"Entfeuchtung m\xF6glich",dehumidify_tooltip_yes:"Zuluft ({supply}\xA0g/m\xB3) ist trockener als Raumluft ({extract}\xA0g/m\xB3).",dehumidify_tooltip_no:"Zuluft ({supply}\xA0g/m\xB3) enth\xE4lt mindestens so viel Feuchte wie Raumluft ({extract}\xA0g/m\xB3).",hrv_spread_small:"Temperaturdifferenz zwischen innen und au\xDFen liegt unter 2\xA0\xB0C \u2013 zu gering f\xFCr eine stabile Berechnung.",filter_days:"Filter: {days}\xA0T.",balance_delta:"Bilanz {delta}",heat_recovery:"W\xE4rmer\xFCckgewinnung",recovered_heat:"Zur\xFCckgewonnene W\xE4rme",heat_loss:"W\xE4rmeverlust",temp_gain:"Temp.-Gewinn (\u0394T)",temp_cooling:"K\xFChlung (\u0394T)",error_partial_write:"{unit} fehlgeschlagen ({reason}). Bereits aktualisiert: {updated_units}.",cross_vent_active:"Querl\xFCftung aktiv",cross_vent_flow:"{supply_units} ({supply_flow}\xA0m\xB3/h) \u2192 {extract_units} ({extract_flow}\xA0m\xB3/h)",toast_sensor_sent:"Sensorregelung an alle Ger\xE4te gesendet",toast_sensor_sent_partial:"Sensorregelung an {count}/{total} Ger\xE4te gesendet",toast_sensor_already_active:"Sensorregelung ist bereits aktiv",toast_sensor_mixed:"Sensorregelung ({sensor_count}\xD7) und ausgeglichene L\xFCftung ({value}\xA0m\xB3/h, {plain_count}\xD7 ohne Sensoren) gesendet",field_external_input_level:"Schaltstufe",field_external_input_on_delay:"Einschaltverz\xF6gerung",field_external_input_run_on:"Nachlaufzeit",opens_in_new_tab:"\xF6ffnet in neuem Tab",gateway_hw_fw:"FW {version}",gateway_hw_fw_dated:"FW {version} ({date})",clock_synced:"Uhr synchron",clock_no_ntp:"Kein NTP",clock_tz_mismatch:"Zeitzone weicht ab",clock_drift:"Uhrabweichung",unit_address:"Nr.\xA0{slave}",cancelling:"Wird abgebrochen\u2026",copy_result_with_warnings:"Auf {count} R\xE4ume kopiert (mit Hinweisen: {details})",copy_result_with_warnings_one:"Auf 1 Raum kopiert (mit Hinweisen: {details})",copy_result_aborted:"Kopieren vorzeitig beendet \u2013 {aborted} von {total} R\xE4umen abgebrochen",copy_result_aborted_one:"Kopieren vorzeitig beendet \u2013 1 von {total} R\xE4umen abgebrochen",copy_detail_clamped:"{count} begrenzt",copy_detail_unsupported:"{count} nicht unterst\xFCtzt",copy_detail_skipped:"{count} \xFCbersprungen",copy_detail_warnings:"{count} Hinweise",copy_detail_warnings_one:"1 Hinweis"}};var Xt=4e3,Xe=2147483647,Zt=1e3,Ye="mv-fallback-toast-live",_e="mv-fallback-toast",qe="http://www.w3.org/2000/svg",Qt=9,we={info:"color-mix(in srgb, var(--primary-color, #03a9f4) 68%, var(--primary-text-color, #f5f5f5))",success:"color-mix(in srgb, var(--success-color, #10b981) 72%, var(--primary-text-color, #f5f5f5))",warning:"color-mix(in srgb, var(--warning-color, #ffa600) 64%, var(--primary-text-color, #f5f5f5))",error:"var(--error-color, #e53935)"},_=null,B=null,ae=null,ke=0;function Jt(t){return typeof t=="string"&&Object.hasOwn(we,t)?t:"info"}function er(t,e){let r=typeof e=="string"?e.trim():"";if(r)return S(r);let n=typeof t?.documentElement?.lang=="string"?t.documentElement.lang.trim():"";return n?S(n):S(Y(void 0,void 0,void 0,{includeBrowser:!0}))}function Ze(t){let e=t;return typeof e.nodeType=="number"&&typeof e.isConnected=="boolean"}function tr(t){if(t){if(Ze(t))return t.nodeType===Qt?t:t.ownerDocument;let e=t.document;if(e&&typeof e.querySelector=="function")return e}return typeof document<"u"?document:null}function rr(t){let e=t?.CustomEvent;return typeof e=="function"?e:typeof CustomEvent=="function"?CustomEvent:null}function nr(t){return t?.querySelector("home-assistant")?!0:typeof document<"u"&&t!==document?!!document.querySelector("home-assistant"):!1}function or(t,e,r){let n=t.getElementById(Ye);return n||(n=t.createElement("div"),n.id=Ye,n.className="mv-fallback-toast-live",n.setAttribute("role","region"),n.setAttribute("aria-atomic","true"),n.style.cssText=["position: fixed","bottom: 20px","left: 50%","transform: translateX(-50%)","z-index: 9999","max-width: min(92vw, 460px)","pointer-events: none"].join("; "),t.body.appendChild(n)),n.setAttribute("aria-label",r?"Benachrichtigungen":"Notifications"),n.setAttribute("aria-live",e?"assertive":"polite"),n}function ir(t,e,r){let n=t.createElement("button");n.type="button",n.className="mv-fallback-toast-close",n.setAttribute("aria-label",e?"Schlie\xDFen":"Close"),n.style.cssText=["appearance: none","box-sizing: border-box","display: inline-flex","align-items: center","justify-content: center","min-width: 24px","min-height: 24px","width: 24px","height: 24px","margin: 0","padding: 0","margin-inline-start: auto","border: none","border-radius: 9999px","background: transparent","color: inherit","cursor: pointer","flex-shrink: 0"].join("; ");let o=t.createElementNS(qe,"svg");o.setAttribute("viewBox","0 0 16 16"),o.setAttribute("width","14"),o.setAttribute("height","14"),o.setAttribute("aria-hidden","true"),o.style.display="block";let i=t.createElementNS(qe,"path");return i.setAttribute("d","M4 4l8 8M12 4l-8 8"),i.setAttribute("stroke","currentColor"),i.setAttribute("stroke-width","1.8"),i.setAttribute("stroke-linecap","round"),o.appendChild(i),n.appendChild(o),n.addEventListener("click",a=>{a.stopPropagation(),r()}),n}function Te(t){ke+=1,_!==null&&(clearTimeout(_),_=null),ae!==null&&(ae(),ae=null),B!==null&&(B.remove(),B=null),t?.getElementById(_e)?.remove(),typeof document<"u"&&t!==document&&document.getElementById(_e)?.remove()}function wn(){Te()}function ar(t,e,r,n,o){if(!t?.body)return;Te(t);let i=r==="error",a=er(t,o),c=or(t,i,a),s=t.createElement("div");s.id=_e,s.className=`mv-fallback-toast is-${r}`,s.setAttribute("role",i?"alert":"status"),s.setAttribute("aria-live",i?"assertive":"polite"),s.setAttribute("aria-atomic","true"),s.style.cssText=["box-sizing: border-box","display: inline-flex","align-items: center","gap: 10px","max-width: 100%","padding: 10px 12px 10px 16px","border-radius: 12px","background: var(--ha-card-background, var(--card-background-color, #1f242c))","color: var(--primary-text-color, #f5f5f5)","border-width: 1px","border-style: solid","border-color: var(--divider-color, rgba(255, 255, 255, 0.14))",`border-inline-start: 4px solid ${N(we,r)??we.info}`,"box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28)","font-size: var(--ha-font-size-m, 0.875rem)","line-height: var(--ha-line-height-normal, 1.45)","overflow-wrap: anywhere","pointer-events: auto","cursor: pointer"].join("; ");let d=()=>{B===s&&Te(t)},v=t.createElement("span");v.textContent=e;let u=ir(t,a,d);s.append(v,u),s.addEventListener("click",d);let p=!1,h=!1,f=n,w=0,k=g=>{_!==null&&(clearTimeout(_),_=null),!(B!==s||g<=0||p||h)&&(w=Date.now(),_=oe(setTimeout(d,Math.min(g,Xe))))},$=()=>{if(_===null)return;clearTimeout(_),_=null;let g=Math.max(0,Date.now()-w),z=Math.min(n,Zt);f=Math.max(z,f-g)};n>0&&(s.addEventListener("mouseenter",()=>{p=!0,$()}),s.addEventListener("mouseleave",()=>{p=!1,h||k(f)}),s.addEventListener("focusin",()=>{h=!0,$()}),s.addEventListener("focusout",g=>{let z=g.relatedTarget;z&&Ze(z)&&s.contains(z)||(h=!1,p||k(f))}));let T=g=>{g.key!=="Escape"||g.defaultPrevented||g.isComposing||g.repeat||g.altKey||g.ctrlKey||g.metaKey||g.shiftKey||d()};c.appendChild(s),B=s,t.addEventListener("keydown",T),ae=()=>{t.removeEventListener("keydown",T)},n>0&&k(n)}function sr(t,e,r){let n=rr(e);if(!n)return;let o=()=>new n("hass-notification",{bubbles:!0,composed:!0,detail:r}),i=!1;if(t&&typeof t.dispatchEvent=="function"){let a=o();if(t===e)t.dispatchEvent(a),i=!0;else if(e&&typeof e.addEventListener=="function"){let c=s=>{s===a&&(i=!0)};e.addEventListener("hass-notification",c,!0);try{t.dispatchEvent(a)}finally{e.removeEventListener("hass-notification",c,!0)}}else t.dispatchEvent(a)}!i&&e&&typeof e.dispatchEvent=="function"&&e.dispatchEvent(o())}function kn(t,e){let r=String(t??"").trim();if(!r)return;let n=e??{},o=typeof n.durationMs=="number"&&Number.isFinite(n.durationMs)&&n.durationMs>=0?Math.min(n.durationMs,Xe)+0:Xt,i=Jt(n.kind),a={message:r,duration:o},c=n.host,s=tr(c),d=s?.defaultView??(typeof window<"u"?window:null),v=++ke;sr(c,d,a),v===ke&&!n.disableFallback&&!nr(s)&&ar(s,r,i,o,n.lang)}function Qe(t,e,r,n="horizontal",o=!1,i){if(!Number.isInteger(r)||r<=0)return null;let a=n==="horizontal"||n==="both",c=n==="vertical"||n==="both",s=o?"ArrowLeft":"ArrowRight",d=o?"ArrowRight":"ArrowLeft",v=0,u=0;if(a&&t===s||c&&t==="ArrowDown")v=1,u=e>=0?(e+1)%r:0;else if(a&&t===d||c&&t==="ArrowUp")v=-1,u=e>=0?(e-1+r)%r:r-1;else if(t==="Home")v=1,u=0;else if(t==="End")v=-1,u=r-1;else return null;if(!i)return u;for(let p=0;p<r;p+=1){let h=((u+p*v)%r+r)%r;if(!i(h))return h}return null}function lr(t){if(typeof getComputedStyle=="function"&&getComputedStyle(t).direction==="rtl")return!0;try{if(typeof t.matches=="function"&&t.matches(":dir(rtl)"))return!0}catch{}let e=(t.closest("[dir]")?.getAttribute("dir")??"").trim().toLowerCase();return e?e==="rtl":!1}function cr(t,e){let r=e??(typeof Element<"u"&&t instanceof Element?t:null);if(r&&lr(r))return!0;let n=r?.ownerDocument?.documentElement??(typeof document<"u"?document.documentElement:null);return n?n.dir.trim().toLowerCase()==="rtl"?!0:typeof getComputedStyle=="function"&&getComputedStyle(n).direction==="rtl":!1}function dr(t,e,r,n,o={}){if(t.defaultPrevented||t.isComposing||t.altKey||t.ctrlKey||t.metaKey||t.shiftKey)return!1;let i=e.indexOf(r);if(i<0)return!1;let a=o.rtl??cr(t.currentTarget??t.target,o.dirElement),c=o.isDisabled,s=Qe(t.key,i,e.length,o.orientation??"horizontal",a,c?d=>c(e[d],d):void 0);return s===null?!1:(t.preventDefault(),n(e[s],s),!0)}var Hn=35,mr=new Set(["humidity_control","co2_control","automatic"]),ur=new Set(["humidity_control","co2_control","automatic","interval","temperature_program","night_ventilation"]),vr=/\{([^{}]+)\}/g,pr=/\p{Cc}/u,hr=/^[a-zA-Z][a-zA-Z0-9+.-]*:/,fr=/[\p{Cc}\s]+/gu,br=/^(?:javascript|vbscript|data):/i,gr=9;function yr(t){return typeof t=="string"&&mr.has(t.trim())}function Nn(t){return typeof t=="string"&&ur.has(t.trim())}function Dn(t){return t==="failed"||t==="mismatch"||t==="unconfirmed"}function In(t){if(typeof t=="string")return t.trim()||void 0;if(typeof t=="number"&&Number.isFinite(t))return String(t)}function Bn(t){return typeof t!="number"||!Number.isFinite(t)?"neutral":t>1200?"error":t>=800?"warn":"ok"}var xr={mismatch:{labelKey:"mismatch",tone:"warn",icon:"mdi:alert-outline"},unconfirmed:{labelKey:"unconfirmed",tone:"warn",icon:"mdi:clock-alert-outline"},unverifiable:{labelKey:"unverifiable",tone:"info",icon:"mdi:information-outline"},failed:{labelKey:"failed",tone:"error",icon:"mdi:alert-circle-outline"}};function zn(t,e,r,n){if(t==="confirmed")return n?.showConfirmed?{status:"confirmed",label:r.confirmed,tone:"ok",icon:"mdi:check-circle-outline",detail:null}:null;if(t==="mismatch"||t==="unconfirmed"||t==="unverifiable"||t==="failed"){let o=xr[t],i=typeof e=="string"&&e.trim()||null;return{status:t,label:r[o.labelKey],tone:o.tone,icon:o.icon,detail:i}}return t==="pending"||n?.levelSource==="pending"?{status:"pending",label:r.pending,tone:"info",icon:"mdi:progress-clock",detail:null}:null}function rt(t,e){return t.replace(vr,(r,n)=>{let o=N(e,n);return o!==void 0?String(o):r})}function Pn(t,e,r,n,o){let i={supply:ce(e,1,n),extract:ce(r,1,n)};return o!==void 0?rt(o,i):G(x,n,t===!0?"dehumidify_tooltip_yes":"dehumidify_tooltip_no",i)}function Un(t,e){if(!t)return"";let r=new Set;for(let n of e){let o=n?.trim();o&&r.add(o)}return r.size===0?"":Array.from(r).sort().map(n=>{let o=N(t,n);return`${n}:${o?.state??""}:${o?.last_updated??""}`}).join("|")}function Kn(t,e){return[...e.sensorTargets.map(r=>({unitName:r.unitName,run:()=>tt(t,"select","select_option",{entity_id:r.entityId,option:r.option})})),...e.plainBalancedTargets.map(r=>({unitName:r.unitName,run:()=>tt(t,"meltem_ventilation","set_airflow",{supply_airflow:r.airflow,extract_airflow:r.airflow},{device_id:r.deviceId})}))]}function Vn(t){return!!(t.operation_mode_entity_id?.trim()&&t.default_sensor_mode?.trim())}function Wn(t,e){let r=[],n=[],o=Number.isFinite(e)&&e>0?Math.max(1,Math.round(e)):1;for(let i of t){if(!i.available)continue;let a=i.operation_mode_entity_id?.trim()||"",c=i.default_sensor_mode?.trim()||"";if(a&&c){yr(i.operation_mode)||r.push({entityId:a,unitName:i.name,option:c});continue}let s=i.device_id?.trim()||"";if(!s)continue;if(!(typeof i.supply_air_flow=="number"&&Number.isFinite(i.supply_air_flow)&&typeof i.extract_air_flow=="number"&&Number.isFinite(i.extract_air_flow)&&i.supply_air_flow===i.extract_air_flow)){let v=Number.isFinite(i.max_airflow)?Math.round(i.max_airflow):0,u=v>0?v:100;n.push({deviceId:s,unitName:i.name,airflow:Math.min(u,o)})}}return{sensorTargets:r,plainBalancedTargets:n}}async function jn(t,e,r,n){let o=t.length,i=[];for(let a of t){if(!r())return{ok:!1,updated:i,aborted:!0};try{await a.run(),i.push(a.unitName),n&&r()&&n(i.length,o)}catch(c){if(!r())return{ok:!1,updated:i,aborted:!0};let s=Se(c,void 0,e),d=i.length>0?G(x,e,"error_partial_write",{unit:a.unitName,reason:s,updated_units:i.join(", ")}):s;return{ok:!1,updated:i,aborted:!1,failedUnit:a.unitName,errorMessage:d}}}return r()?{ok:!0,updated:i,aborted:!1}:{ok:!1,updated:i,aborted:!0}}function Je(t,e,r){return Y(t,e,r)}var et=new Set(ie);function nt(t){let e=typeof t=="string"?t.trim().toLowerCase().replace(/_/g,"-"):"";if(e){if(et.has(e))return e;let r=e.split("-")[0];if(et.has(r))return r}return ie[0]}function G(t,e,r,n){let o=t[nt(e)],i=N(o,r)??"";return n?rt(i,n):i}function ot(t,e){return t[nt(e)]}function se(t){if(t){let e=t;if(typeof e.nodeType=="number"){let r=e.nodeType===gr?t:e.ownerDocument;if(r?.defaultView)return r.defaultView}else{let r=t;if(r.window===t)return t;if(r.document?.defaultView)return r.document.defaultView}}return typeof window<"u"?window:null}function it(t){let e=t?.CustomEvent;return typeof e=="function"?e:typeof CustomEvent=="function"?CustomEvent:null}function Ce(t,e){if(!t||typeof t.dispatchEvent!="function")return;let r=typeof e=="string"?e.trim():"";if(!r)return;let n=it(se(t));n&&t.dispatchEvent(new n("hass-more-info",{detail:{entityId:r},bubbles:!0,composed:!0}))}function F(t){if(typeof t!="string")return null;let e=t.trim();return!e||pr.test(e)||e.includes("\\")||e.startsWith("//")||hr.test(e)?null:e}function at(t){let e=F(t);return e?.startsWith("/")?e:"/"}function st(t,e){if(e.startsWith("/"))return e;let n=at(t).replace(/\/+$/,"").split("/").filter(Boolean);return n.length>=2?`/${n.slice(0,-1).join("/")}/${e}`:n.length===1?`/${n[0]}/${e}`:`/${e}`}function _r(t,e){let r=F(e);return r?st(t,r):at(t)}function wr(t,e){let r=F(t);if(!r)return;let n=se(e?.host);if(!n)return;let o=st(n.location?.pathname??"",r),i=e?.replace===!0,a=n.history,c=i?a?.replaceState:a?.pushState;if(typeof c=="function")try{c.call(a,null,"",o)}catch{return}let s=it(n);s&&typeof n.dispatchEvent=="function"&&n.dispatchEvent(new s("location-changed",{detail:{replace:i}}))}function Gn(t,e){let r=F(t);return r?e===!0||r.startsWith("/"):!1}function Fn(t,e){let r=se(e)?.location?.pathname??"";return _r(r,t)}function Yn(t,e){if(t.defaultPrevented||t.metaKey||t.ctrlKey||t.shiftKey||t.altKey||t.button!==0)return;let r=F(e);if(!r){typeof e=="string"&&br.test(e.replace(fr,""))&&t.preventDefault();return}t.preventDefault(),wr(r,{host:t.currentTarget??t.target})}function qn(t,e){let r=typeof e=="string"?[e]:e;r.length!==0&&t.updateComplete.then(()=>{let n=t.shadowRoot;if(!(!t.isConnected||!n))for(let o of r){if(!o)continue;let i;try{i=n.querySelectorAll(o)}catch{continue}for(let a of i)if(!a.disabled&&!a.hidden&&typeof a.focus=="function"){a.focus();return}}},()=>{})}async function tt(t,e,r,n={},o){let i=e.trim(),a=r.trim();if(!i||!a){let s=S(Je(t));throw new Error(s?`Ung\xFCltiger Home-Assistant-Dienst \u201E${i}.${a}\u201C`:`Invalid Home Assistant service "${i}.${a}"`)}if(typeof t?.callService=="function"){o?await t.callService(i,a,n,o):await t.callService(i,a,n);return}if(typeof t?.callWS=="function"){let s={type:"call_service",domain:i,service:a,service_data:n};o&&(s.target=o),await t.callWS(s);return}let c=S(Je(t));throw new Error(c?`Home-Assistant-Dienst ${i}.${a} kann nicht aufgerufen werden`:`Unable to call Home Assistant service ${i}.${a}`)}function kr(t){let e=t.trim().toLowerCase(),r=/^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(e);if(r){let o=r[1],i=o.length===3?`${o[0]}${o[0]}${o[1]}${o[1]}${o[2]}${o[2]}`:o;return[Number.parseInt(i.slice(0,2),16),Number.parseInt(i.slice(2,4),16),Number.parseInt(i.slice(4,6),16)]}let n=/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/.exec(e);return n?[Number(n[1]),Number(n[2]),Number(n[3])]:null}function Xn(t,e){if(typeof e?.themes?.darkMode=="boolean")return e.themes.darkMode;let r=se(t);if(t&&r&&typeof r.getComputedStyle=="function"){let n=r.getComputedStyle(t),o=n.getPropertyValue("--ha-card-background").trim()||n.getPropertyValue("--card-background-color").trim(),i=o?kr(o):null;if(i)return .2126*i[0]+.7152*i[1]+.0722*i[2]<128}return!!r?.matchMedia?.("(prefers-color-scheme: dark)").matches}var lt={synced:{labelKey:"clock_synced",tone:"ok",icon:"mdi:clock-check-outline"},no_ntp:{labelKey:"clock_no_ntp",tone:"warn",icon:"mdi:clock-alert-outline"},tz_mismatch:{labelKey:"clock_tz_mismatch",tone:"warn",icon:"mdi:clock-edit-outline"},clock_drift:{labelKey:"clock_drift",tone:"warn",icon:"mdi:clock-alert-outline"}};function Ee(t){return typeof t!="string"?null:t.trim()||null}function oo(t){return t?.status==="running"||t?.status==="verifying"}function io(t){return!t||t==="unknown"?null:Object.hasOwn(lt,t)?lt[t]:null}function ao(t,e){let r=Ee(t.model_id),n=Ee(t.sw_version),o=Ee(t.sw_build_date),i=[];return r&&i.push(r),n&&i.push(o?G(x,e,"gateway_hw_fw_dated",{version:n,date:o}):G(x,e,"gateway_hw_fw",{version:n})),i.length>0?i.join(" \xB7 "):null}var Tr=2147483647;function ct(t){return t!==null&&(!!t.hidden||t.visibilityState==="hidden")}function Cr(t){return typeof t=="object"&&t!==null&&"then"in t&&typeof t.then=="function"}var dt=class{constructor(e){this._id=null;this._gen=0;this._ms=0;this._callback=null;this._pauseWhenHidden=!1;this._onVisible=null;this._listeningDoc=null;this._handleVisibilityChange=()=>{if(!this._isHostConnected()){this._pauseForDisconnect();return}!ct(this._listeningDoc)&&this._onVisible&&this._invoke(this._onVisible)};this._host=e,this._connected=typeof e.isConnected=="boolean"?e.isConnected:!0,this._observeHostConnected=e.isConnected===!0,e.addController(this)}get running(){return this._id!==null}get intervalMs(){return this._id!==null?this._ms:0}_isHostConnected(){return this._connected&&(!this._observeHostConnected||this._host.isConnected!==!1)}_invoke(e){let r=e();Cr(r)&&Promise.resolve(r).catch(()=>{})}_resolveDocument(){return this._host.ownerDocument??(typeof document<"u"?document:null)}_clearTimer(){this._gen+=1,this._id!==null&&(clearInterval(this._id),this._id=null)}_detachVisibilityListener(){let e=this._listeningDoc;e&&(this._listeningDoc=null,e.removeEventListener("visibilitychange",this._handleVisibilityChange))}_pauseForDisconnect(){this._clearTimer(),this._detachVisibilityListener()}_syncVisibilityListener(){let e=this._onVisible?this._resolveDocument():null;if(!e){this._detachVisibilityListener();return}this._listeningDoc!==e&&(this._detachVisibilityListener(),e.addEventListener("visibilitychange",this._handleVisibilityChange),this._listeningDoc=e)}_startTimer(){let e=++this._gen;this._id=oe(setInterval(()=>{if(e!==this._gen)return;if(!this._isHostConnected()){this._pauseForDisconnect();return}if(this._pauseWhenHidden&&ct(this._resolveDocument()))return;let r=this._callback;r&&this._invoke(r)},this._ms))}ensure(e,r,n){if(!Number.isFinite(r)||r<=0){this.stop();return}let o=Math.min(r,Tr),i=n?.pauseWhenHidden??!1,a=n?.onVisible??null,c=this._ms===o;if(this._callback=e,this._ms=o,this._pauseWhenHidden=i,this._onVisible=a,!this._isHostConnected()){this._pauseForDisconnect();return}(this._id===null||!c)&&(this._clearTimer(),this._startTimer()),this._syncVisibilityListener()}stop(){this._clearTimer(),this._ms=0,this._callback=null,this._pauseWhenHidden=!1,this._onVisible=null,this._detachVisibilityListener()}hostConnected(){this._connected=!0,this._observeHostConnected=this._host.isConnected===!0,this._callback&&(this._id===null&&this._startTimer(),this._syncVisibilityListener())}hostDisconnected(){this._connected=!1,this._observeHostConnected=!1,this._pauseForDisconnect()}};var mt={ok:" is-ok",warn:" is-warn",error:" is-error",info:" is-info",subtle:" is-subtle",muted:" is-muted",intensive:" is-intensive"},ut={fan:" is-fan",ok:" is-ok",info:" is-info",warn:" is-warn",error:" is-error",intensive:" is-intensive",off:" is-off"},Er="mdi:information-outline",$r=16,ht=/\p{Cc}/u;function ft(t){return t==="error"||t==="warning"?t:"info"}function $e(t,e,r){let n=t.trim();if(!n)return l;let o=e?.trim()||"";return m`
    <div class="mv-error-box" role=${o||l}>
      <span class="mv-error-msg">
        <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
        <span>${n}</span>
      </span>
      ${r}
    </div>
  `}function Sr(t){if(typeof t!="string")return"";let e=t.trim();return Object.hasOwn(mt,e)?mt[e]:""}function Ar(t){if(typeof t!="string")return"";let e=t.trim();return Object.hasOwn(ut,e)?ut[e]:""}function Rr(t){let e=!!(t.content&&t.content!==l),r=t.extraClass?.trim()||"",n=["mv-live-region"];r&&n.push(r),e||n.push("is-empty");let o=t.role===void 0?"alert":t.role,i=t.politeness??(o==="alert"?"assertive":"polite");return m`
    <div
      class=${n.join(" ")}
      role=${o||l}
      aria-live=${i}
      aria-atomic=${t.atomic===!1?"false":"true"}
    >
      ${e?t.content:l}
    </div>
  `}function bt(t,e,r,n="alert"){return $e(t,n,r?m`
          <button type="button" class="mv-retry-btn" @click=${r}>
            <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
            <span>${e?.trim()||x.en.retry}</span>
          </button>
        `:l)}function po(t){let e=t.message?.trim()||"";if(!e)return l;let r=t.actionsClass?.trim()||"",n=t.retry??null,o=n?.extraClass?.trim()||"",i=o?`mv-retry-btn ${o}`:"mv-retry-btn",a=t.dismissLabel.trim()||x.en.close,c=t.dismissIconOnly??!0,s=m`
    <span class=${r||l}>
      ${n?m`
              <button
                type="button"
                class=${i}
                data-action=${n.dataAction?.trim()||l}
                aria-busy=${n.busy?"true":l}
                ?disabled=${!!n.disabled}
                @click=${n.onRetry}
              >
                <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                <span>${n.label.trim()||x.en.retry}</span>
              </button>
            `:l}
      <button
        type="button"
        class="mv-retry-btn"
        data-action=${t.dismissDataAction?.trim()||l}
        aria-label=${c?a:l}
        title=${c?a:l}
        @click=${t.onDismiss}
      >
        ${c?m`<ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>`:m`<span>${a}</span>`}
      </button>
    </span>
  `;return $e(e,t.role===void 0?null:t.role,s)}function ho(t,e,r,n="alert"){let o=e?.trim()||x.en.close,i=r?m`<button
        type="button"
        class="mv-retry-btn"
        aria-label=${o}
        title=${o}
        @click=${r}
      ><ha-icon icon="mdi:close" aria-hidden="true"></ha-icon></button>`:l;return $e(t,n,i)}function fo(t,e,r,n){let o=t?bt(t,e,r,null):l;return Rr({content:o,role:"alert",politeness:"assertive",extraClass:n})}function Lr(t,e){let r=t.trim();if(!r)return l;let n=e?.trim()||Er;return m`
    <div class="mv-empty-state" role="status">
      <ha-icon icon=${n} aria-hidden="true"></ha-icon>
      <span>${r}</span>
    </div>
  `}function Mr(t,e){let r=e?.trim()||"";return m`
    <div
      class="mv-skeleton"
      role="status"
      aria-busy="true"
      aria-label=${r||l}
    >
      ${t.map((n,o)=>{let i=Number.isFinite(n)&&n>0?Math.max(1,Math.round(n)):$r;return m`<div
          class="mv-skel-box"
          style=${o===0&&t.length>1?`height:${i}px;width:45%`:`height:${i}px`}
        ></div>`})}
    </div>
  `}function bo(t){let e=ot(x,t.lang),r=t.error?.trim()||null,n=t.emptyMessage?.trim()||null;if(!t.hasData){if(t.loading&&!(t.errorFirst&&r))return m`
        <ha-card class="is-chrome-state">
          ${Mr(t.skeletonHeights,e.loading)}
        </ha-card>
      `;if(r)return m`
        <ha-card class="is-chrome-state">
          ${bt(r,e.retry,t.onRetry)}
        </ha-card>
      `}return!t.hasData||n?m`
      <ha-card class="is-chrome-state">
        ${Lr(n??e.no_units,t.emptyIcon)}
      </ha-card>
    `:null}function go(t){let e=t.icon?.trim()||"",r=t.title.trim(),n=!!(t.titleSuffix&&t.titleSuffix!==l),o=!!(t.iconContent&&t.iconContent!==l),i=Ar(t.badgeTone),a=l;o?a=m`<span class="mv-icon-badge${i}" aria-hidden="true">${t.iconContent}</span>`:e&&(a=m`<span class="mv-icon-badge${i}" aria-hidden="true"><ha-icon icon=${e} aria-hidden="true"></ha-icon></span>`);let c=t.heading!==!1&&!!r,s=l;return c?s=m`<h2 class="mv-card-title"><span>${r}</span></h2>`:r&&(s=m`<div class="mv-card-title"><span>${r}</span></div>`),m`
    <div class="mv-card-header">
      <div class="mv-card-header-start">
        ${a}
        ${s}
        ${n?t.titleSuffix:l}
      </div>
      ${t.trailing??l}
    </div>
  `}function Or(t){let e=ft(t);return e==="error"?"mdi:alert-circle-outline":e==="warning"?"mdi:alert-outline":"mdi:information-outline"}function yo(t){let e=t.title.trim(),r=t.detail?.trim()||"";if(!e&&!r)return l;let n=ft(t.severity),o=t.icon?.trim()||Or(n),i=t.extraClass?.trim()||"",a=i?`mv-alert-row sev-${n} ${i}`:`mv-alert-row sev-${n}`,c=t.titleClass?.trim()||"mv-alert-row-title",s=m`
    ${e?m`<span class=${c}>${e}</span>`:l}
    ${r?m`<span class="mv-alert-row-detail">${r}</span>`:l}
  `;if(t.onClick)return m`
      <button type="button" class=${a} @click=${t.onClick}>
        <ha-icon class="mv-alert-row-icon" icon=${o} aria-hidden="true"></ha-icon>
        <span class="mv-alert-row-text">${s}</span>
        ${t.action??l}
      </button>
    `;let d=t.role?.trim()||"";return m`
    <div class=${a} role=${d||l}>
      <ha-icon class="mv-alert-row-icon" icon=${o} aria-hidden="true"></ha-icon>
      <div class="mv-alert-row-text">${s}</div>
      ${t.action??l}
    </div>
  `}function xo(t,e){let r=["mv-chip"];e.compact&&r.push("is-compact"),e.muted&&r.push("is-muted");let n=Sr(e.tone).trim();n&&!r.includes(n)&&r.push(n);let o=e.tooltip?.text?.trim()||"",i=!!o,a=e.title?.trim()||"",c=e.entityId?.trim()||"",s=!!(c||e.onClick);i&&r.push("has-tip"),i&&s&&r.push("is-interactive");let d=e.extraClass?.trim()||"";d&&r.push(d);let v=r.join(" "),u=e.icon?.trim()||"",p;if(typeof e.label=="string"){let f=e.label.trim();p=f?m`<span>${f}</span>`:l}else p=e.label;let h=m`
    ${u?m`<ha-icon icon=${u} aria-hidden="true"></ha-icon>`:l}
    ${p}
    ${e.trailing??l}
  `;if(i&&e.tooltip){let f=e.tooltip.label.trim(),w=e.tooltip.position==="bottom"?"bottom":"top",k=m`
      <mv-tooltip
        class="mv-chip-tip"
        .text=${o}
        .label=${f}
        .position=${w}
      ></mv-tooltip>
    `;if(s){let $=e.ariaLabel?.trim()||"",T=e.onClick??(()=>Ce(t,c));return m`
        <span class=${v}>
          <button
            type="button"
            class="mv-chip-main"
            title=${a||l}
            aria-label=${$||l}
            @click=${T}
          >
            ${h}
          </button>
          ${k}
        </span>
      `}return m`
      <span class=${v} title=${a||l}>
        ${h}
        ${k}
      </span>
    `}if(s){let f=e.ariaLabel?.trim()||"",w=e.onClick??(()=>Ce(t,c));return m`
      <button
        type="button"
        class=${v}
        title=${a||l}
        aria-label=${f||l}
        @click=${w}
      >
        ${h}
      </button>
    `}return m`
    <span class=${v} title=${a||l}>
      ${h}
    </span>
  `}function _o(t){let e=["mv-coupling-bracket",t.linked?"is-linked":"is-split"];t.locked&&e.push("is-locked");let r=t.extraClass?.trim()||"";r&&e.push(r);let n=t.ariaLabel.trim(),o=t.title?.trim()||n,i=t.locked?"mdi:lock-outline":t.linked?"mdi:link-variant":"mdi:link-variant-off";return m`
    <button
      type="button"
      role="switch"
      class=${e.join(" ")}
      aria-checked=${t.linked?"true":"false"}
      aria-disabled=${t.locked?"true":l}
      aria-label=${n||l}
      title=${o||l}
      ?disabled=${!!t.disabled}
      @click=${t.onClick}
    >
      <svg
        class="mv-coupling-bracket-svg"
        viewBox="0 0 28 66"
        preserveAspectRatio="none"
        fill="none"
        aria-hidden="true"
      >
        ${t.linked?ye`
                <path
                  class="mv-coupling-arm is-linked"
                  d="M 27 15 L 18 15 Q 14 15 14 19 L 14 22"
                  vector-effect="non-scaling-stroke"
                />
                <path
                  class="mv-coupling-arm is-linked"
                  d="M 14 44 L 14 47 Q 14 51 18 51 L 27 51"
                  vector-effect="non-scaling-stroke"
                />
              `:ye`
                <path
                  class="mv-coupling-arm is-supply"
                  d="M 27 15 L 18 15 Q 14 15 14 19 L 14 21"
                  vector-effect="non-scaling-stroke"
                />
                <path
                  class="mv-coupling-arm is-extract"
                  d="M 14 45 L 14 47 Q 14 51 18 51 L 27 51"
                  vector-effect="non-scaling-stroke"
                />
              `}
      </svg>
      <span class="mv-coupling-bracket-node" aria-hidden="true">
        <ha-icon icon=${i} aria-hidden="true"></ha-icon>
      </span>
    </button>
  `}function vt(t){return t.hidden||t.disabled||t.getAttribute("aria-disabled")==="true"?!1:typeof t.focus=="function"}function pt(t){if("getRootNode"in t&&typeof t.getRootNode=="function"){let e=t.getRootNode();if(e&&"activeElement"in e){let r=e.activeElement;if(r)return r}}return typeof document<"u"?document.activeElement:null}function Hr(t,e={}){if(t.isComposing||t.altKey||t.ctrlKey||t.metaKey)return!1;if(t.key==="Escape")return t.defaultPrevented||t.shiftKey?!1:(t.preventDefault(),t.stopPropagation(),e.onClose?.(),e.restoreFocusTo?.focus?.(),!0);if(t.key==="Tab")return e.onClose?.(),!0;if((t.key==="Enter"||t.key===" ")&&!t.defaultPrevented&&!t.shiftKey){let s=e.container??(t.currentTarget&&"querySelectorAll"in t.currentTarget?t.currentTarget:null),d=s?pt(s):null;return d instanceof HTMLAnchorElement&&d.classList.contains("mv-menu-item")&&vt(d)?(t.preventDefault(),t.stopPropagation(),d.click(),!0):!1}if(t.key!=="ArrowDown"&&t.key!=="ArrowUp"&&t.key!=="Home"&&t.key!=="End")return!1;let r=e.container??(t.currentTarget&&"querySelectorAll"in t.currentTarget?t.currentTarget:null);if(!r)return!1;let n=e.itemSelector?.trim()||".mv-menu-item",o=Array.from(r.querySelectorAll(n)).filter(vt);if(o.length===0)return!1;let i=pt(r),a=i?o.indexOf(i):-1,c;return t.key==="Home"?c=0:t.key==="End"?c=o.length-1:t.key==="ArrowDown"?c=a<0?0:(a+1)%o.length:c=a<0?o.length-1:(a-1+o.length)%o.length,t.preventDefault(),t.stopPropagation(),o[c].focus(),!0}function Nr(t){if(typeof t!="string"||ht.test(t))return null;let e=t.trim();return!e||e.includes("\\")?null:e.startsWith("/")&&!e.startsWith("//")?e:gt(e)}function wo(t){if(!t.open)return l;let e=["mv-menu-panel"];t.align==="start"&&e.push("is-align-start");let r=t.extraClass?.trim()||"";r&&e.push(r);let n=t.ariaLabel?.trim()||"",o=t.labelledBy?.trim()||"",i=!!(t.footer&&t.footer!==l);return m`
    <div
      class=${e.join(" ")}
      role="menu"
      aria-label=${n||l}
      aria-labelledby=${o||l}
      @keydown=${a=>Hr(a,{onClose:t.onClose,restoreFocusTo:t.restoreFocusTo})}
    >
      ${t.items.map(a=>{if(a==="divider")return m`<hr class="mv-menu-divider" aria-hidden="true" />`;if("kind"in a){let T=a.label.trim();if(!T)return l;let g=a.className?.trim()||"";return m`<div class=${g||l} role="presentation">${T}</div>`}let c=a.label.trim();if(!c)return l;let s=a.icon?.trim()||"",d=a.trailingIcon?.trim()||"",v=a.meta?.trim()||"",u=a.title?.trim()||"",p=a.role??(a.active!==void 0?"menuitemradio":"menuitem"),h=p==="menuitemradio"||p==="menuitemcheckbox",f=["mv-menu-item"];a.active&&f.push("is-active");let w=a.extraClass?.trim()||"";w&&f.push(w);let k=m`
          ${s?m`<ha-icon icon=${s} aria-hidden="true"></ha-icon>`:l}
          <span>${c}</span>
          ${v?m`<span class="mv-menu-item-meta">${v}</span>`:l}
          ${d?m`<ha-icon icon=${d} aria-hidden="true"></ha-icon>`:l}
        `,$=Nr(a.href);if($&&!a.disabled){let T=!$.startsWith("/");return m`
            <a
              class=${f.join(" ")}
              role=${p}
              href=${$}
              title=${u||l}
              rel=${T?"noopener noreferrer":l}
              aria-checked=${h?a.active?"true":"false":l}
              @click=${a.onSelect??l}
            >
              ${k}
            </a>
          `}return m`
          <button
            type="button"
            class=${f.join(" ")}
            role=${p}
            title=${u||l}
            aria-checked=${h?a.active?"true":"false":l}
            ?disabled=${!!a.disabled}
            @click=${a.onSelect??l}
          >
            ${k}
          </button>
        `})}
      ${i?m`<div class="mv-menu-footer" role="presentation">${t.footer}</div>`:l}
    </div>
  `}function gt(t){if(typeof t!="string"||ht.test(t))return null;let e=t.trim();if(!e||e.includes("\\"))return null;let r;try{r=new URL(e)}catch{return null}return r.protocol!=="http:"&&r.protocol!=="https:"||!e.slice(r.protocol.length).startsWith("//")?null:e}function ko(t){let e=gt(t.href),r=typeof t.label=="string"?t.label.trim():"";if(!e||!r)return l;let n=t.newTabLabel?.trim()||"",o=n?`${r} (${n})`:void 0,i=t.extraClass?.trim()||"",a=i?`mv-ext-link ${i}`:"mv-ext-link";return m`
    <a
      class=${a}
      href=${e}
      target="_blank"
      rel="noopener noreferrer"
      aria-label=${o??l}
    ><span>${r}</span><ha-icon class="mv-ext-link-icon" icon="mdi:open-in-new" aria-hidden="true"></ha-icon></a>
  `}var H={ATTRIBUTE:1,CHILD:2,PROPERTY:3,BOOLEAN_ATTRIBUTE:4,EVENT:5,ELEMENT:6},yt=t=>(...e)=>({_$litDirective$:t,values:e}),le=class{constructor(e){}get _$AU(){return this._$AM._$AU}_$AT(e,r,n){this._$Ct=e,this._$AM=r,this._$Ci=n}_$AS(e,r){return this.update(e,r)}update(e,r){return this.render(...r)}};var{I:Dr}=Ge,xt=t=>t;var wt=t=>t.strings===void 0,_t=()=>document.createComment(""),$o=(t,e,r)=>{let n=t._$AA.parentNode,o=e===void 0?t._$AB:e._$AA;if(r===void 0){let i=n.insertBefore(_t(),o),a=n.insertBefore(_t(),o);r=new Dr(i,a,t,t.options)}else{let i=r._$AB.nextSibling,a=r._$AM,c=a!==t;if(c){let s;r._$AQ?.(t),r._$AM=t,r._$AP!==void 0&&(s=t._$AU)!==a._$AU&&r._$AP(s)}if(i!==o||c){let s=r._$AA;for(;s!==i;){let d=xt(s).nextSibling;xt(n).insertBefore(s,o),s=d}}}return r},So=(t,e,r=t)=>(t._$AI(e,r),t),Ir={},kt=(t,e=Ir)=>t._$AH=e,Ao=t=>t._$AH,Ro=t=>{t._$AR(),t._$AA.remove()};var No=yt(class extends le{constructor(t){if(super(t),t.type!==H.PROPERTY&&t.type!==H.ATTRIBUTE&&t.type!==H.BOOLEAN_ATTRIBUTE)throw Error("The `live` directive is not allowed on child or event bindings");if(!wt(t))throw Error("`live` bindings can only contain a single expression")}render(t){return t}update(t,[e]){if(e===y||e===l)return e;let r=t.element,n=t.name;if(t.type===H.PROPERTY){if(e===r[n])return y}else if(t.type===H.BOOLEAN_ATTRIBUTE){if(!!e===r.hasAttribute(n))return y}else if(t.type===H.ATTRIBUTE&&r.getAttribute(n)===e+"")return y;return kt(t),e}});export{Re as a,b,m as c,ye as d,y as e,l as f,I as g,H as h,yt as i,le as j,$o as k,So as l,kt as m,Ao as n,Ro as o,No as p,oe as q,Nt as r,Dt as s,It as t,an as u,Bt as v,zt as w,Pt as x,Ut as y,Kt as z,Vt as A,Wt as B,jt as C,Gt as D,Ft as E,Yt as F,qt as G,x as H,Xe as I,wn as J,kn as K,dr as L,Hn as M,yr as N,Nn as O,Dn as P,In as Q,Bn as R,zn as S,rt as T,Pn as U,Un as V,Kn as W,Vn as X,Wn as Y,jn as Z,Je as _,nt as $,G as aa,ot as ba,Ce as ca,wr as da,Gn as ea,Fn as fa,Yn as ga,qn as ha,tt as ia,Xn as ja,oo as ka,io as la,ao as ma,Tr as na,dt as oa,Sr as pa,Ar as qa,Rr as ra,bt as sa,po as ta,ho as ua,fo as va,Lr as wa,Mr as xa,bo as ya,go as za,yo as Aa,xo as Ba,_o as Ca,wo as Da,ko as Ea};
