// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as U,b as ne,c as B}from"./chunk-NDTPOFRI.js";var V=globalThis,ie=i=>i,P=V.trustedTypes,oe=P?P.createPolicy("lit-html",{createHTML:i=>i}):void 0,F="$lit$",f=`lit$${Math.random().toFixed(9).slice(2)}$`,Y="?"+f,ke=`<${Y}>`,x=document,C=()=>x.createComment(""),E=i=>i===null||typeof i!="object"&&typeof i!="function",G=Array.isArray,pe=i=>G(i)||typeof i?.[Symbol.iterator]=="function",q=`[ 	
\f\r]`,A=/<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g,se=/-->/g,ae=/>/g,b=RegExp(`>|${q}(?:([^\\s"'>=/]+)(${q}*=${q}*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`,"g"),le=/'/g,ce=/"/g,he=/^(?:script|style|textarea|title)$/i,J=i=>(e,...t)=>({_$litType$:i,strings:e,values:t}),R=J(1),Ve=J(2),Fe=J(3),y=Symbol.for("lit-noChange"),d=Symbol.for("lit-nothing"),de=new WeakMap,_=x.createTreeWalker(x,129);function ue(i,e){if(!G(i)||!i.hasOwnProperty("raw"))throw Error("invalid template strings array");return oe!==void 0?oe.createHTML(e):e}var me=(i,e)=>{let t=i.length-1,r=[],n,o=e===2?"<svg>":e===3?"<math>":"",s=A;for(let l=0;l<t;l++){let a=i[l],p,h,c=-1,m=0;for(;m<a.length&&(s.lastIndex=m,h=s.exec(a),h!==null);)m=s.lastIndex,s===A?h[1]==="!--"?s=se:h[1]!==void 0?s=ae:h[2]!==void 0?(he.test(h[2])&&(n=RegExp("</"+h[2],"g")),s=b):h[3]!==void 0&&(s=b):s===b?h[0]===">"?(s=n??A,c=-1):h[1]===void 0?c=-2:(c=s.lastIndex-h[2].length,p=h[1],s=h[3]===void 0?b:h[3]==='"'?ce:le):s===ce||s===le?s=b:s===se||s===ae?s=A:(s=b,n=void 0);let g=s===b&&i[l+1].startsWith("/>")?" ":"";o+=s===A?a+ke:c>=0?(r.push(p),a.slice(0,c)+F+a.slice(c)+f+g):a+f+(c===-2?l:g)}return[ue(i,o+(i[t]||"<?>")+(e===2?"</svg>":e===3?"</math>":"")),r]},T=class i{constructor({strings:e,_$litType$:t},r){let n;this.parts=[];let o=0,s=0,l=e.length-1,a=this.parts,[p,h]=me(e,t);if(this.el=i.createElement(p,r),_.currentNode=this.el.content,t===2||t===3){let c=this.el.content.firstChild;c.replaceWith(...c.childNodes)}for(;(n=_.nextNode())!==null&&a.length<l;){if(n.nodeType===1){if(n.hasAttributes())for(let c of n.getAttributeNames())if(c.endsWith(F)){let m=h[s++],g=n.getAttribute(c).split(f),L=/([.?@])?(.*)/.exec(m);a.push({type:1,index:o,name:L[2],strings:g,ctor:L[1]==="."?z:L[1]==="?"?H:L[1]==="@"?I:$}),n.removeAttribute(c)}else c.startsWith(f)&&(a.push({type:6,index:o}),n.removeAttribute(c));if(he.test(n.tagName)){let c=n.textContent.split(f),m=c.length-1;if(m>0){n.textContent=P?P.emptyScript:"";for(let g=0;g<m;g++)n.append(c[g],C()),_.nextNode(),a.push({type:2,index:++o});n.append(c[m],C())}}}else if(n.nodeType===8)if(n.data===Y)a.push({type:2,index:o});else{let c=-1;for(;(c=n.data.indexOf(f,c+1))!==-1;)a.push({type:7,index:o}),c+=f.length-1}o++}}static createElement(e,t){let r=x.createElement("template");return r.innerHTML=e,r}};function w(i,e,t=i,r){if(e===y)return e;let n=r!==void 0?t._$Co?.[r]:t._$Cl,o=E(e)?void 0:e._$litDirective$;return n?.constructor!==o&&(n?._$AO?.(!1),o===void 0?n=void 0:(n=new o(i),n._$AT(i,t,r)),r!==void 0?(t._$Co??=[])[r]=n:t._$Cl=n),n!==void 0&&(e=w(i,n._$AS(i,e.values),n,r)),e}var N=class{constructor(e,t){this._$AV=[],this._$AN=void 0,this._$AD=e,this._$AM=t}get parentNode(){return this._$AM.parentNode}get _$AU(){return this._$AM._$AU}u(e){let{el:{content:t},parts:r}=this._$AD,n=(e?.creationScope??x).importNode(t,!0);_.currentNode=n;let o=_.nextNode(),s=0,l=0,a=r[0];for(;a!==void 0;){if(s===a.index){let p;a.type===2?p=new S(o,o.nextSibling,this,e):a.type===1?p=new a.ctor(o,a.name,a.strings,this,e):a.type===6&&(p=new D(o,this,e)),this._$AV.push(p),a=r[++l]}s!==a?.index&&(o=_.nextNode(),s++)}return _.currentNode=x,n}p(e){let t=0;for(let r of this._$AV)r!==void 0&&(r.strings!==void 0?(r._$AI(e,r,t),t+=r.strings.length-2):r._$AI(e[t])),t++}},S=class i{get _$AU(){return this._$AM?._$AU??this._$Cv}constructor(e,t,r,n){this.type=2,this._$AH=d,this._$AN=void 0,this._$AA=e,this._$AB=t,this._$AM=r,this.options=n,this._$Cv=n?.isConnected??!0}get parentNode(){let e=this._$AA.parentNode,t=this._$AM;return t!==void 0&&e?.nodeType===11&&(e=t.parentNode),e}get startNode(){return this._$AA}get endNode(){return this._$AB}_$AI(e,t=this){e=w(this,e,t),E(e)?e===d||e==null||e===""?(this._$AH!==d&&this._$AR(),this._$AH=d):e!==this._$AH&&e!==y&&this._(e):e._$litType$!==void 0?this.$(e):e.nodeType!==void 0?this.T(e):pe(e)?this.k(e):this._(e)}O(e){return this._$AA.parentNode.insertBefore(e,this._$AB)}T(e){this._$AH!==e&&(this._$AR(),this._$AH=this.O(e))}_(e){this._$AH!==d&&E(this._$AH)?this._$AA.nextSibling.data=e:this.T(x.createTextNode(e)),this._$AH=e}$(e){let{values:t,_$litType$:r}=e,n=typeof r=="number"?this._$AC(e):(r.el===void 0&&(r.el=T.createElement(ue(r.h,r.h[0]),this.options)),r);if(this._$AH?._$AD===n)this._$AH.p(t);else{let o=new N(n,this),s=o.u(this.options);o.p(t),this.T(s),this._$AH=o}}_$AC(e){let t=de.get(e.strings);return t===void 0&&de.set(e.strings,t=new T(e)),t}k(e){G(this._$AH)||(this._$AH=[],this._$AR());let t=this._$AH,r,n=0;for(let o of e)n===t.length?t.push(r=new i(this.O(C()),this.O(C()),this,this.options)):r=t[n],r._$AI(o),n++;n<t.length&&(this._$AR(r&&r._$AB.nextSibling,n),t.length=n)}_$AR(e=this._$AA.nextSibling,t){for(this._$AP?.(!1,!0,t);e!==this._$AB;){let r=ie(e).nextSibling;ie(e).remove(),e=r}}setConnected(e){this._$AM===void 0&&(this._$Cv=e,this._$AP?.(e))}},$=class{get tagName(){return this.element.tagName}get _$AU(){return this._$AM._$AU}constructor(e,t,r,n,o){this.type=1,this._$AH=d,this._$AN=void 0,this.element=e,this.name=t,this._$AM=n,this.options=o,r.length>2||r[0]!==""||r[1]!==""?(this._$AH=Array(r.length-1).fill(new String),this.strings=r):this._$AH=d}_$AI(e,t=this,r,n){let o=this.strings,s=!1;if(o===void 0)e=w(this,e,t,0),s=!E(e)||e!==this._$AH&&e!==y,s&&(this._$AH=e);else{let l=e,a,p;for(e=o[0],a=0;a<o.length-1;a++)p=w(this,l[r+a],t,a),p===y&&(p=this._$AH[a]),s||=!E(p)||p!==this._$AH[a],p===d?e=d:e!==d&&(e+=(p??"")+o[a+1]),this._$AH[a]=p}s&&!n&&this.j(e)}j(e){e===d?this.element.removeAttribute(this.name):this.element.setAttribute(this.name,e??"")}},z=class extends ${constructor(){super(...arguments),this.type=3}j(e){this.element[this.name]=e===d?void 0:e}},H=class extends ${constructor(){super(...arguments),this.type=4}j(e){this.element.toggleAttribute(this.name,!!e&&e!==d)}},I=class extends ${constructor(e,t,r,n,o){super(e,t,r,n,o),this.type=5}_$AI(e,t=this){if((e=w(this,e,t,0)??d)===y)return;let r=this._$AH,n=e===d&&r!==d||e.capture!==r.capture||e.once!==r.once||e.passive!==r.passive,o=e!==d&&(r===d||n);n&&this.element.removeEventListener(this.name,this,r),o&&this.element.addEventListener(this.name,this,e),this._$AH=e}handleEvent(e){typeof this._$AH=="function"?this._$AH.call(this.options?.host??this.element,e):this._$AH.handleEvent(e)}},D=class{constructor(e,t,r){this.element=e,this.type=6,this._$AN=void 0,this._$AM=t,this.options=r}get _$AU(){return this._$AM._$AU}_$AI(e){w(this,e)}},Ye={M:F,P:f,A:Y,C:1,L:me,R:N,D:pe,V:w,I:S,H:$,N:H,U:I,B:z,F:D},Ae=V.litHtmlPolyfillSupport;Ae?.(T,S),(V.litHtmlVersions??=[]).push("3.3.3");var fe=(i,e,t)=>{let r=t?.renderBefore??e,n=r._$litPart$;if(n===void 0){let o=t?.renderBefore??null;r._$litPart$=n=new S(e.insertBefore(C(),o),o,void 0,t??{})}return n._$AI(i),n};var W=globalThis,j=W.ShadowRoot&&(W.ShadyCSS===void 0||W.ShadyCSS.nativeShadow)&&"adoptedStyleSheets"in Document.prototype&&"replace"in CSSStyleSheet.prototype,Z=Symbol(),ve=new WeakMap,M=class{constructor(e,t,r){if(this._$cssResult$=!0,r!==Z)throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");this.cssText=e,this.t=t}get styleSheet(){let e=this.o,t=this.t;if(j&&e===void 0){let r=t!==void 0&&t.length===1;r&&(e=ve.get(t)),e===void 0&&((this.o=e=new CSSStyleSheet).replaceSync(this.cssText),r&&ve.set(t,e))}return e}toString(){return this.cssText}},ge=i=>new M(typeof i=="string"?i:i+"",void 0,Z),u=(i,...e)=>{let t=i.length===1?i[0]:e.reduce((r,n,o)=>r+(s=>{if(s._$cssResult$===!0)return s.cssText;if(typeof s=="number")return s;throw Error("Value passed to 'css' function must be a 'css' function result: "+s+". Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.")})(n)+i[o+1],i[0]);return new M(t,i,Z)},be=(i,e)=>{if(j)i.adoptedStyleSheets=e.map(t=>t instanceof CSSStyleSheet?t:t.styleSheet);else for(let t of e){let r=document.createElement("style"),n=W.litNonce;n!==void 0&&r.setAttribute("nonce",n),r.textContent=t.cssText,i.appendChild(r)}},Q=j?i=>i:i=>i instanceof CSSStyleSheet?(e=>{let t="";for(let r of e.cssRules)t+=r.cssText;return ge(t)})(i):i;var{is:Ce,defineProperty:Ee,getOwnPropertyDescriptor:Te,getOwnPropertyNames:Re,getOwnPropertySymbols:Me,getPrototypeOf:Oe}=Object,K=globalThis,_e=K.trustedTypes,Le=_e?_e.emptyScript:"",Ue=K.reactiveElementPolyfillSupport,O=(i,e)=>i,X={toAttribute(i,e){switch(e){case Boolean:i=i?Le:null;break;case Object:case Array:i=i==null?i:JSON.stringify(i)}return i},fromAttribute(i,e){let t=i;switch(e){case Boolean:t=i!==null;break;case Number:t=i===null?null:Number(i);break;case Object:case Array:try{t=JSON.parse(i)}catch{t=null}}return t}},ye=(i,e)=>!Ce(i,e),xe={attribute:!0,type:String,converter:X,reflect:!1,useDefault:!1,hasChanged:ye};Symbol.metadata??=Symbol("metadata"),K.litPropertyMetadata??=new WeakMap;var v=class extends HTMLElement{static addInitializer(e){this._$Ei(),(this.l??=[]).push(e)}static get observedAttributes(){return this.finalize(),this._$Eh&&[...this._$Eh.keys()]}static createProperty(e,t=xe){if(t.state&&(t.attribute=!1),this._$Ei(),this.prototype.hasOwnProperty(e)&&((t=Object.create(t)).wrapped=!0),this.elementProperties.set(e,t),!t.noAccessor){let r=Symbol(),n=this.getPropertyDescriptor(e,r,t);n!==void 0&&Ee(this.prototype,e,n)}}static getPropertyDescriptor(e,t,r){let{get:n,set:o}=Te(this.prototype,e)??{get(){return this[t]},set(s){this[t]=s}};return{get:n,set(s){let l=n?.call(this);o?.call(this,s),this.requestUpdate(e,l,r)},configurable:!0,enumerable:!0}}static getPropertyOptions(e){return this.elementProperties.get(e)??xe}static _$Ei(){if(this.hasOwnProperty(O("elementProperties")))return;let e=Oe(this);e.finalize(),e.l!==void 0&&(this.l=[...e.l]),this.elementProperties=new Map(e.elementProperties)}static finalize(){if(this.hasOwnProperty(O("finalized")))return;if(this.finalized=!0,this._$Ei(),this.hasOwnProperty(O("properties"))){let t=this.properties,r=[...Re(t),...Me(t)];for(let n of r)this.createProperty(n,t[n])}let e=this[Symbol.metadata];if(e!==null){let t=litPropertyMetadata.get(e);if(t!==void 0)for(let[r,n]of t)this.elementProperties.set(r,n)}this._$Eh=new Map;for(let[t,r]of this.elementProperties){let n=this._$Eu(t,r);n!==void 0&&this._$Eh.set(n,t)}this.elementStyles=this.finalizeStyles(this.styles)}static finalizeStyles(e){let t=[];if(Array.isArray(e)){let r=new Set(e.flat(1/0).reverse());for(let n of r)t.unshift(Q(n))}else e!==void 0&&t.push(Q(e));return t}static _$Eu(e,t){let r=t.attribute;return r===!1?void 0:typeof r=="string"?r:typeof e=="string"?e.toLowerCase():void 0}constructor(){super(),this._$Ep=void 0,this.isUpdatePending=!1,this.hasUpdated=!1,this._$Em=null,this._$Ev()}_$Ev(){this._$ES=new Promise(e=>this.enableUpdating=e),this._$AL=new Map,this._$E_(),this.requestUpdate(),this.constructor.l?.forEach(e=>e(this))}addController(e){(this._$EO??=new Set).add(e),this.renderRoot!==void 0&&this.isConnected&&e.hostConnected?.()}removeController(e){this._$EO?.delete(e)}_$E_(){let e=new Map,t=this.constructor.elementProperties;for(let r of t.keys())this.hasOwnProperty(r)&&(e.set(r,this[r]),delete this[r]);e.size>0&&(this._$Ep=e)}createRenderRoot(){let e=this.shadowRoot??this.attachShadow(this.constructor.shadowRootOptions);return be(e,this.constructor.elementStyles),e}connectedCallback(){this.renderRoot??=this.createRenderRoot(),this.enableUpdating(!0),this._$EO?.forEach(e=>e.hostConnected?.())}enableUpdating(e){}disconnectedCallback(){this._$EO?.forEach(e=>e.hostDisconnected?.())}attributeChangedCallback(e,t,r){this._$AK(e,r)}_$ET(e,t){let r=this.constructor.elementProperties.get(e),n=this.constructor._$Eu(e,r);if(n!==void 0&&r.reflect===!0){let o=(r.converter?.toAttribute!==void 0?r.converter:X).toAttribute(t,r.type);this._$Em=e,o==null?this.removeAttribute(n):this.setAttribute(n,o),this._$Em=null}}_$AK(e,t){let r=this.constructor,n=r._$Eh.get(e);if(n!==void 0&&this._$Em!==n){let o=r.getPropertyOptions(n),s=typeof o.converter=="function"?{fromAttribute:o.converter}:o.converter?.fromAttribute!==void 0?o.converter:X;this._$Em=n;let l=s.fromAttribute(t,o.type);this[n]=l??this._$Ej?.get(n)??l,this._$Em=null}}requestUpdate(e,t,r,n=!1,o){if(e!==void 0){let s=this.constructor;if(n===!1&&(o=this[e]),r??=s.getPropertyOptions(e),!((r.hasChanged??ye)(o,t)||r.useDefault&&r.reflect&&o===this._$Ej?.get(e)&&!this.hasAttribute(s._$Eu(e,r))))return;this.C(e,t,r)}this.isUpdatePending===!1&&(this._$ES=this._$EP())}C(e,t,{useDefault:r,reflect:n,wrapped:o},s){r&&!(this._$Ej??=new Map).has(e)&&(this._$Ej.set(e,s??t??this[e]),o!==!0||s!==void 0)||(this._$AL.has(e)||(this.hasUpdated||r||(t=void 0),this._$AL.set(e,t)),n===!0&&this._$Em!==e&&(this._$Eq??=new Set).add(e))}async _$EP(){this.isUpdatePending=!0;try{await this._$ES}catch(t){Promise.reject(t)}let e=this.scheduleUpdate();return e!=null&&await e,!this.isUpdatePending}scheduleUpdate(){return this.performUpdate()}performUpdate(){if(!this.isUpdatePending)return;if(!this.hasUpdated){if(this.renderRoot??=this.createRenderRoot(),this._$Ep){for(let[n,o]of this._$Ep)this[n]=o;this._$Ep=void 0}let r=this.constructor.elementProperties;if(r.size>0)for(let[n,o]of r){let{wrapped:s}=o,l=this[n];s!==!0||this._$AL.has(n)||l===void 0||this.C(n,void 0,o,l)}}let e=!1,t=this._$AL;try{e=this.shouldUpdate(t),e?(this.willUpdate(t),this._$EO?.forEach(r=>r.hostUpdate?.()),this.update(t)):this._$EM()}catch(r){throw e=!1,this._$EM(),r}e&&this._$AE(t)}willUpdate(e){}_$AE(e){this._$EO?.forEach(t=>t.hostUpdated?.()),this.hasUpdated||(this.hasUpdated=!0,this.firstUpdated(e)),this.updated(e)}_$EM(){this._$AL=new Map,this.isUpdatePending=!1}get updateComplete(){return this.getUpdateComplete()}getUpdateComplete(){return this._$ES}shouldUpdate(e){return!0}update(e){this._$Eq&&=this._$Eq.forEach(t=>this._$ET(t,this[t])),this._$EM()}updated(e){}firstUpdated(e){}};v.elementStyles=[],v.shadowRootOptions={mode:"open"},v[O("elementProperties")]=new Map,v[O("finalized")]=new Map,Ue?.({ReactiveElement:v}),(K.reactiveElementVersions??=[]).push("2.1.2");var ee=globalThis,k=class extends v{constructor(){super(...arguments),this.renderOptions={host:this},this._$Do=void 0}createRenderRoot(){let e=super.createRenderRoot();return this.renderOptions.renderBefore??=e.firstChild,e}update(e){let t=this.render();this.hasUpdated||(this.renderOptions.isConnected=this.isConnected),super.update(e),this._$Do=fe(t,this.renderRoot,this.renderOptions)}connectedCallback(){super.connectedCallback(),this._$Do?.setConnected(!0)}disconnectedCallback(){super.disconnectedCallback(),this._$Do?.setConnected(!1)}render(){return y}};k._$litElement$=!0,k.finalized=!0,ee.litElementHydrateSupport?.({LitElement:k});var Pe=ee.litElementPolyfillSupport;Pe?.({LitElement:k});(ee.litElementVersions??=[]).push("4.2.2");function Ne(i){i?.unref?.()}var ut=u`
  :host {
    display: block;

    /* HA-native typography scale with readable >= 12px floor */
    --mv-font-xs: max(12px, var(--ha-font-size-s, 0.78rem));
    --mv-font-s: max(12.5px, var(--ha-font-size-s, 0.8125rem));
    --mv-font-m: var(--ha-font-size-m, 0.875rem);
    --mv-font-l: var(--ha-font-size-l, 1rem);
    --mv-card-title-size: var(--ha-font-size-l, 1rem);

    --mv-lh-tight: var(--ha-line-height-condensed, 1.28);
    --mv-lh-normal: var(--ha-line-height-normal, 1.45);

    /* Radii, surfaces & borders */
    --mv-radius-s: 6px;
    --mv-radius-m: 10px;
    --mv-radius-pill: 999px;

    --mv-divider: var(--divider-color, rgba(127, 127, 127, 0.24));
    --mv-border-strong: var(--divider-color, rgba(127, 127, 127, 0.36));
    --mv-surface-card: var(--ha-card-background, var(--card-background-color, #fff));
    --mv-surface-subtle: color-mix(
      in srgb,
      var(--secondary-background-color, rgba(127, 127, 127, 0.08)) 50%,
      var(--mv-surface-card)
    );
    --mv-hover-bg: color-mix(in srgb, var(--primary-color, #03a9f4) 7%, transparent);
    --mv-focus-ring: 2px solid var(--primary-color, #03a9f4);
    /* WCAG 2.1 AA accent & muted tokens: darken bright HA accents on light cards, brighten on dark cards. */
    --mv-warn-accent: color-mix(in srgb, var(--warning-color, #ffa600) 64%, var(--primary-text-color));
    --mv-primary-accent: color-mix(in srgb, var(--primary-color, #03a9f4) 68%, var(--primary-text-color));
    --mv-primary-ink: color-mix(in srgb, var(--primary-color, #03a9f4) 60%, var(--primary-text-color));
    /* Primary filled CTA surface: >= 4.5:1 with white text AND >= 3.0:1 vs both Light and Dark card surfaces. */
    --mv-primary-fill: color-mix(in srgb, var(--primary-color, #03a9f4) 74%, #000);
    --mv-subtle-muted: color-mix(in srgb, var(--secondary-text-color) 70%, var(--primary-text-color));

    /* Meltem semantic air-stream & HVAC accents */
    --mv-supply-color: var(--info-color, #0288d1);
    --mv-extract-color: #f57c00;
    --mv-outdoor-color: #26a69a;
    --mv-exhaust-color: #78909c;
    --mv-recovery-color: var(--success-color, #10b981);
    --mv-intensive-color: #ef6c00;
    --mv-co2-color: #8b5cf6;
    --mv-voc-color: #db2777;
    /* WCAG 2.1 AA graphical/icon mixes (>= 3.0:1 on both Light & Dark card and subtle surfaces). */
    --mv-supply-accent: color-mix(in srgb, var(--mv-supply-color, #0288d1) 78%, var(--primary-text-color));
    --mv-extract-accent: color-mix(in srgb, var(--mv-extract-color, #f57c00) 76%, var(--primary-text-color));
    --mv-outdoor-accent: color-mix(in srgb, var(--mv-outdoor-color, #26a69a) 76%, var(--primary-text-color));
    --mv-exhaust-accent: color-mix(in srgb, var(--mv-exhaust-color, #78909c) 78%, var(--primary-text-color));
    --mv-recovery-accent: color-mix(in srgb, var(--mv-recovery-color, #10b981) 72%, var(--primary-text-color));
    --mv-co2-accent: color-mix(in srgb, var(--mv-co2-color, #8b5cf6) 84%, var(--primary-text-color));
    --mv-voc-accent: color-mix(in srgb, var(--mv-voc-color, #db2777) 82%, var(--primary-text-color));
  }

  /* Elevate active card above grid siblings so floating tooltips & menus never clip under neighbors. */
  :host(:hover),
  :host(:focus-within),
  :host(:has(mv-tooltip[data-open])) {
    position: relative;
    z-index: 20;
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
`,mt=u`
  .mv-select {
    appearance: none;
    -webkit-appearance: none;
    box-sizing: border-box;
    min-height: 40px;
    height: 40px;
    padding-block: 0;
    padding-inline: 12px 36px;
    border-radius: var(--mv-radius-m, 10px);
    border: 1px solid var(--mv-border-strong, rgba(127, 127, 127, 0.36));
    background-color: var(--mv-surface-subtle, rgba(127, 127, 127, 0.08));
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2378828e' stroke-width='2.25' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 11px center;
    background-size: 16px 16px;
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-m, 0.875rem);
    font-weight: 500;
    line-height: 1.25;
    cursor: pointer;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  .mv-select:dir(rtl),
  :host(:dir(rtl)) .mv-select {
    background-position: left 11px center;
  }

  .mv-select:hover:not(:disabled) {
    border-color: var(--primary-color, #03a9f4);
  }

  .mv-select:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-select {
      transition: none;
    }
  }
`,ft=u`
  .mv-divider-list {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
  }

  .mv-divider-item {
    padding: 10px 0;
    border-top: 1px solid var(--mv-divider, rgba(127, 127, 127, 0.24));
    background: transparent;
    transition: background-color 0.15s ease;
  }

  .mv-divider-item:first-child {
    border-top: none;
    padding-top: 4px;
  }

  .mv-divider-item.is-warn {
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 9%, transparent);
    padding-inline: 8px;
    margin-inline: -8px;
    border-radius: var(--mv-radius-s, 6px);
  }

  .mv-divider-item.is-error {
    background: color-mix(in srgb, var(--error-color, #e53935) 9%, transparent);
    padding-inline: 8px;
    margin-inline: -8px;
    border-radius: var(--mv-radius-s, 6px);
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-divider-item {
      transition: none;
    }
  }
`,vt=u`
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
    display: flex;
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 8px;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s, 6px);
    border: 1px solid color-mix(in srgb, var(--mv-alert-color) 40%, transparent);
    border-inline-start: 3px solid var(--mv-alert-color);
    background: color-mix(in srgb, var(--mv-alert-color) 11%, transparent);
    color: var(--primary-text-color);
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
  }

  /* Single 3px accent stripe hierarchy: suppress inner 3px bar when ha-card::before is active. */
  ha-card:is(.tone-blue, .tone-amber, .tone-red, .tone-grey):not(.is-chrome-state) .mv-alert-row {
    border-inline-start-width: 1px;
  }

  .mv-alert-row.sev-error {
    --mv-alert-color: var(--error-color, #e53935);
  }

  .mv-alert-row.sev-warning {
    --mv-alert-color: var(--warning-color, #f59e0b);
    --mv-alert-icon-color: var(--mv-warn-accent);
  }

  .mv-alert-row.sev-info {
    --mv-alert-color: var(--info-color, #039be5);
    --mv-alert-icon-color: var(--mv-supply-accent);
  }

  .mv-alert-row-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 17px;
    height: 17px;
    line-height: 1;
    --mdc-icon-size: 17px;
    color: var(--mv-alert-icon-color, var(--mv-alert-color));
    flex-shrink: 0;
    margin-top: 1px;
  }

  .mv-alert-row-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1 1 140px;
  }

  .mv-alert-row-title {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color);
    overflow-wrap: anywhere;
  }

  .mv-alert-row-detail {
    font-size: var(--mv-font-xs);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }
`,gt=u`
  ha-card {
    display: block;
    box-sizing: border-box;
    container-type: inline-size;
    position: relative;
    overflow: visible;
    padding: 14px 16px;
    color: var(--primary-text-color);
    background: var(--mv-surface-card);
  }

  .mv-live-region.is-empty {
    height: 0;
    overflow: hidden;
    pointer-events: none;
  }

  .mv-stack {
    display: flex;
    flex-direction: column;
    gap: var(--mv-stack-gap, 12px);
  }

  .mv-drill-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 12px);
    height: var(--mdc-icon-size, 12px);
    --mdc-icon-size: 12px;
    line-height: 1;
    color: var(--secondary-text-color);
    opacity: 0.78;
    flex-shrink: 0;
    transition: opacity 0.15s ease, color 0.15s ease;
  }

  :host(:dir(rtl)) .mv-drill-icon[icon="mdi:chevron-right"] {
    transform: scaleX(-1);
  }

  .mv-card-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    min-height: 30px;
    margin-bottom: 10px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--mv-divider);
  }

  .mv-card-title {
    font-size: var(--mv-card-title-size, 1rem);
    font-weight: 600;
    line-height: var(--mv-lh-tight, 1.28);
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px;
    color: var(--primary-text-color);
    min-width: 0;
    max-width: 100%;
    overflow-wrap: anywhere;
  }

  .mv-card-title ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    --mdc-icon-size: 20px;
    color: var(--mv-primary-accent);
    line-height: 1;
    flex-shrink: 0;
  }

  .mv-card-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 10px;
    padding-top: 11px;
    margin-bottom: -3px;
    border-top: 1px solid var(--mv-divider);
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
  }

  .mv-skeleton {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .mv-skel-box {
    height: 16px;
    border-radius: var(--mv-radius-s, 6px);
    background: var(--mv-surface-subtle);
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

  .mv-empty-state {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--secondary-text-color);
  }

  .mv-error-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s, 6px);
    background: color-mix(in srgb, var(--error-color, #e53935) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--error-color, #e53935) 40%, transparent);
    border-inline-start: 3px solid var(--error-color, #e53935);
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color);
  }

  ha-card:is(.tone-blue, .tone-amber, .tone-red, .tone-grey):not(.is-chrome-state) .mv-error-box {
    border-inline-start-width: 1px;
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
    color: var(--error-color, #e53935);
    flex-shrink: 0;
  }

  .mv-retry-btn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 6px 10px 4px;
    min-height: 30px;
    border-radius: var(--mv-radius-s, 6px);
    border: 1px solid var(--mv-border-strong);
    background: var(--mv-surface-card);
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
    flex-shrink: 0;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  .mv-retry-btn:hover {
    border-color: var(--primary-color, #03a9f4);
    background: var(--mv-hover-bg);
    color: var(--primary-text-color);
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-skel-box {
      animation: none;
    }
    .mv-drill-icon,
    .mv-retry-btn {
      transition: none;
    }
  }
`,bt=u`
  .mv-btn-primary {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 36px;
    margin: 0;
    padding: 7px 15px 5px;
    border-radius: var(--mv-radius-pill);
    border: 1px solid var(--mv-primary-fill);
    background: var(--mv-primary-fill);
    color: var(--text-primary-color, #fff);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.2;
    vertical-align: middle;
    cursor: pointer;
    --mdc-icon-size: 17px;
    transition: filter 0.15s ease, opacity 0.15s ease;
  }

  .mv-btn-primary ha-icon,
  .mv-btn-tonal ha-icon,
  .mv-btn-secondary ha-icon,
  .mv-icon-btn ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 16px);
    height: var(--mdc-icon-size, 16px);
    line-height: 1;
    flex-shrink: 0;
  }

  .mv-btn-primary ha-icon,
  .mv-btn-tonal ha-icon,
  .mv-btn-secondary ha-icon {
    transform: translateY(-1px);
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
    padding: 7px 14px 5px;
    border-radius: var(--mv-radius-pill);
    border: 1px solid color-mix(in srgb, var(--primary-color, #03a9f4) 48%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 12%, transparent);
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.2;
    vertical-align: middle;
    cursor: pointer;
    --mdc-icon-size: 17px;
    transition: background-color 0.15s ease, border-color 0.15s ease;
  }

  .mv-btn-tonal ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-btn-tonal:hover:not(:disabled) {
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 20%, transparent);
    border-color: var(--primary-color, #03a9f4);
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
    padding: 6px 12px 4px;
    border-radius: var(--mv-radius-pill);
    border: 1px solid var(--mv-border-strong);
    background: var(--mv-surface-subtle);
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    vertical-align: middle;
    cursor: pointer;
    --mdc-icon-size: 15px;
    transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
  }

  a.mv-btn-secondary {
    text-decoration: none;
  }

  .mv-btn-secondary:hover:not(:disabled) {
    border-color: var(--primary-color, #03a9f4);
    background: var(--mv-hover-bg);
    color: var(--primary-text-color);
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
    border-radius: var(--mv-radius-m, 10px);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
    color: var(--primary-text-color);
    vertical-align: middle;
    cursor: pointer;
    flex-shrink: 0;
    --mdc-icon-size: 18px;
    transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
  }

  .mv-icon-btn:hover:not(:disabled) {
    border-color: var(--primary-color, #03a9f4);
    background: var(--mv-hover-bg);
    color: var(--primary-text-color);
  }

  .mv-btn-secondary.is-danger {
    border-color: color-mix(in srgb, var(--error-color, #e53935) 55%, transparent);
    background: color-mix(in srgb, var(--error-color, #e53935) 11%, transparent);
  }

  .mv-btn-primary:disabled,
  .mv-btn-tonal:disabled,
  .mv-btn-secondary:disabled,
  .mv-icon-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-btn-primary,
    .mv-btn-tonal,
    .mv-btn-secondary,
    .mv-icon-btn {
      transition: none;
    }
  }
`,_t=u`
  .mv-segmented {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 2px;
    padding: 2px;
    border-radius: var(--mv-radius-m, 10px);
    background: var(--mv-surface-subtle);
    border: 1px solid var(--mv-divider);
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
    padding: 5px 10px 3px;
    border-radius: calc(var(--mv-radius-m, 10px) - 2px);
    border: 1px solid transparent;
    background: transparent;
    color: color-mix(in srgb, var(--primary-text-color) 74%, var(--secondary-text-color));
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    vertical-align: middle;
    cursor: pointer;
    --mdc-icon-size: 15px;
    transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
  }

  .mv-seg-btn ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 15px);
    height: var(--mdc-icon-size, 15px);
    line-height: 1;
    transform: translateY(-1px);
    flex-shrink: 0;
  }

  .mv-seg-btn:hover:not(:disabled) {
    color: var(--primary-text-color);
    background: var(--mv-hover-bg);
  }

  .mv-seg-btn.is-active,
  .mv-seg-btn[aria-selected="true"],
  .mv-seg-btn[aria-pressed="true"] {
    background: var(--mv-surface-card);
    color: var(--primary-text-color);
    border-color: var(--mv-divider);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }

  .mv-seg-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-seg-btn {
      transition: none;
    }
  }
`,xt=u`
  .mv-confirm-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 10px;
    padding: 9px 11px;
    border-radius: var(--mv-radius-m);
    border: 1px solid color-mix(in srgb, var(--primary-color, #03a9f4) 42%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 10%, transparent);
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color);
  }

  .mv-confirm-bar.is-warn {
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 45%, transparent);
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 12%, transparent);
  }

  .mv-confirm-bar.is-danger {
    border-color: color-mix(in srgb, var(--error-color, #e53935) 42%, transparent);
    border-inline-start: 3px solid var(--error-color, #e53935);
    background: color-mix(in srgb, var(--error-color, #e53935) 10%, var(--mv-surface-card));
  }

  ha-card:is(.tone-blue, .tone-amber, .tone-red, .tone-grey):not(.is-chrome-state)
    .mv-confirm-bar.is-danger {
    border-inline-start-width: 1px;
  }

  .mv-confirm-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    margin-inline-start: auto;
  }
`,yt=u`
  .mv-chip {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 26px;
    margin: 0;
    /* +1px top / -1px bottom optical offset counters Roboto's ~1px cap-to-baseline bias across 1x & 2x DPR. */
    padding: 4px 9px 2px;
    border-radius: var(--mv-radius-pill);
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    vertical-align: middle;
    color: var(--primary-text-color);
    background: var(--mv-surface-subtle);
    border: 1px solid var(--mv-divider);
    --mdc-icon-size: 14px;
    max-width: 100%;
  }

  .mv-chip.is-compact {
    min-height: 22px;
    padding: 3px 8px 1px;
  }

  .mv-chip.is-muted {
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .mv-chip-truncate {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-chip ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 14px);
    height: var(--mdc-icon-size, 14px);
    line-height: 1;
    color: var(--secondary-text-color);
    transform: translateY(-1px);
    flex-shrink: 0;
  }

  button.mv-chip {
    appearance: none;
    font-family: inherit;
    cursor: pointer;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  /* WCAG 2.5.8 >= 24px interactive target floor for clickable compact chips. */
  button.mv-chip.is-compact {
    min-height: 24px;
  }

  button.mv-chip:hover:not(:disabled) {
    border-color: var(--primary-color, #03a9f4);
    background: var(--mv-hover-bg);
  }

  .mv-chip.is-ok {
    background: color-mix(in srgb, var(--success-color, #10b981) 13%, transparent);
    border-color: color-mix(in srgb, var(--success-color, #10b981) 44%, transparent);
  }

  .mv-chip.is-ok ha-icon,
  .mv-chip.is-subtle ha-icon {
    color: var(--mv-recovery-accent);
  }

  .mv-chip.is-warn {
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 13%, transparent);
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 42%, transparent);
  }

  .mv-chip.is-warn ha-icon {
    color: var(--mv-warn-accent);
  }

  .mv-chip.is-error {
    background: color-mix(in srgb, var(--error-color, #e53935) 13%, transparent);
    border-color: color-mix(in srgb, var(--error-color, #e53935) 44%, transparent);
  }

  .mv-chip.is-error ha-icon {
    color: var(--error-color, #e53935);
  }

  .mv-chip.is-info {
    background: color-mix(in srgb, var(--info-color, #0288d1) 13%, transparent);
    border-color: color-mix(in srgb, var(--info-color, #0288d1) 44%, transparent);
  }

  .mv-chip.is-info ha-icon {
    color: var(--mv-supply-accent);
  }

  @media (prefers-reduced-motion: reduce) {
    button.mv-chip {
      transition: none;
    }
  }
`,wt=u`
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
    padding: 8px 10px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-divider);
    background: var(--mv-kpi-bg, var(--mv-surface-subtle));
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    line-height: 1.25;
    text-align: start;
    transition: background-color 0.15s ease, border-color 0.15s ease;
  }

  button.mv-kpi-tile {
    cursor: pointer;
  }

  button.mv-kpi-tile:disabled {
    cursor: default;
  }

  button.mv-kpi-tile:hover:not(:disabled) {
    background: var(--mv-hover-bg);
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 45%, transparent);
  }

  .mv-kpi-tile.is-warn {
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 48%, transparent);
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 10%, var(--mv-surface-subtle));
  }

  .mv-kpi-tile.is-error {
    border-color: color-mix(in srgb, var(--error-color, #e53935) 48%, transparent);
    background: color-mix(in srgb, var(--error-color, #e53935) 10%, var(--mv-surface-subtle));
  }

  .mv-kpi-val {
    font-size: var(--mv-font-m);
    font-weight: 700;
    line-height: 1.25;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-kpi-tile {
      transition: none;
    }
  }
`,$t=u`
  .mv-bordered-list {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--mv-divider);
    border-radius: var(--mv-radius-m);
    overflow: hidden;
  }

  .mv-bordered-row {
    border-bottom: 1px solid var(--mv-divider);
  }

  .mv-bordered-row:last-child {
    border-bottom: none;
  }
`,St=u`
  .mv-disclosure {
    border: 1px solid var(--mv-divider);
    border-radius: var(--mv-radius-m);
    overflow: hidden;
  }

  .mv-disclosure-btn {
    appearance: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 10px 12px;
    border: none;
    background: transparent;
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    cursor: pointer;
    text-align: start;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  .mv-disclosure-btn:hover {
    background: var(--mv-hover-bg);
  }

  .mv-disclosure-left {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .mv-disclosure-left > ha-icon {
    --mdc-icon-size: 18px;
    color: var(--secondary-text-color);
    flex-shrink: 0;
  }

  .mv-disclosure-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  .mv-disclosure-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px 12px 12px;
    border-top: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-disclosure-btn {
      transition: none;
    }
  }
`,kt=u`
  ha-card::before {
    content: "";
    display: none;
    position: absolute;
    inset-inline-start: 0;
    top: 9px;
    bottom: 9px;
    width: 3px;
    border-start-end-radius: 3px;
    border-end-end-radius: 3px;
    background: var(--mv-status-accent, var(--mv-divider));
    pointer-events: none;
  }

  ha-card.tone-blue:not(.is-chrome-state)::before,
  ha-card.tone-amber:not(.is-chrome-state)::before,
  ha-card.tone-red:not(.is-chrome-state)::before,
  ha-card.tone-grey:not(.is-chrome-state)::before {
    display: block;
  }

  ha-card.tone-blue {
    --mv-status-accent: var(--info-color, #0288d1);
  }
  ha-card.tone-amber {
    --mv-status-accent: var(--warning-color, #f59e0b);
  }
  ha-card.tone-red {
    --mv-status-accent: var(--error-color, #e53935);
  }
  ha-card.tone-grey {
    --mv-status-accent: var(--disabled-text-color, #9e9e9e);
  }
`;function ze(i){return U(i)?"Unbekannter Fehler":"Unknown error"}function te(i,e,t){let r=e??ze(t);if(i instanceof Error)return i.message.trim()||i.name||r;if(typeof i=="string")return i.trim()||r;if(i&&typeof i=="object"){let n=i;if(typeof n.message=="string"&&n.message.trim())return n.message.trim();let o=n.error;if(o&&typeof o=="object"){let s=o.message;if(typeof s=="string"&&s.trim())return s.trim()}if(typeof o=="string"&&o.trim())return o.trim();if(typeof n.code=="string"&&n.code.trim())return n.code.trim();try{let s=JSON.stringify(i);if(s&&s!=="{}")return s}catch{}}return r}var He=3e4;function we(i,e){if(!i)return!1;let t=Object.keys(i),r=Object.keys(e);if(t.length!==r.length)return!1;for(let n=0;n<t.length;n+=1){let o=t[n];if(!Object.hasOwn(e,o))return!1;let s=i[o],l=e[o];if(s!==l&&!(typeof s=="object"&&s!==null&&typeof l=="object"&&l!==null&&JSON.stringify(s)===JSON.stringify(l)))return!1}return!0}var $e=class{constructor(e,t){this._hass=null;this._connection=null;this._readyConn=null;this._unsub=null;this._data=null;this._loading=!1;this._error=null;this._state="idle";this._fallbackInFlight=!1;this._retryAfterMs=0;this._clockOffsetMs=0;this._lastWatchKey="";this._lastParams=null;this._gen=0;this._refreshSeq=0;this._fallbackSeq=0;this._onConnectionReady=()=>{!this._connected||!this._hass||(this._error||this._state==="fallback"||this._state==="idle")&&(this._retryAfterMs=0,this.sync(!1))};this.retry=()=>{this._error=null,this._retryAfterMs=0,this._lastParams=null,this._lastWatchKey="",this._teardown();let e=this._loading;this.sync(!1),e===this._loading&&this._host.requestUpdate()};this._host=e,this._options=t,this._connected=typeof Element<"u"&&e instanceof Element?e.isConnected:!0,e.addController(this)}get hass(){return this._hass}get data(){return this._data}get loading(){return this._loading}get error(){return this._error}get isSubscribed(){return this._state==="subscribed"}get retryAfterMs(){return this._retryAfterMs}get clockOffsetMs(){return this._clockOffsetMs}serverNowMs(e=Date.now()){return e+this._clockOffsetMs}_cooldownMs(){return this._options.retryCooldownMs??He}_detachReadyListener(){this._readyConn&&typeof this._readyConn.removeEventListener=="function"&&this._readyConn.removeEventListener("ready",this._onConnectionReady),this._readyConn=null}_attachReadyListener(e){this._readyConn!==e&&(this._detachReadyListener(),e&&typeof e.addEventListener=="function"&&(e.addEventListener("ready",this._onConnectionReady),this._readyConn=e))}_safeUnsub(e){if(e)try{Promise.resolve(e()).catch(()=>{})}catch{}}_teardown(){this._gen+=1,this._state="idle",this._connection=null,this._detachReadyListener(),this._fallbackInFlight=!1;let e=this._unsub;this._unsub=null,this._safeUnsub(e)}_applyData(e){let t=Date.now(),r=e&&typeof e=="object"&&"server_now_utc"in e?e.server_now_utc:void 0,n=typeof r=="string"?Date.parse(r):Number.NaN;this._clockOffsetMs=Number.isFinite(n)?n-t:0,this._data=e,this._loading=!1,this._error=null,this._retryAfterMs=this._state==="fallback"?t+this._cooldownMs():0,this._options.onData?.(e,t),this._lastWatchKey=this._options.getWatchKey(),this._host.requestUpdate()}_handleError(e){this._loading=!1;let t=this._hass?.locale?.language??this._hass?.language;this._error=te(e,void 0,t),this._retryAfterMs=Date.now()+this._cooldownMs(),this._host.requestUpdate()}hostConnected(){this._connected=!0,this._hass&&(this._attachReadyListener(this._hass.connection??null),this.sync(!1))}hostDisconnected(){this._connected=!1,this._loading=!1,this._retryAfterMs=0,this._teardown()}setHass(e){if(this._hass=e||null,!this._hass){this._lastParams=null,this._lastWatchKey="",this._loading=!1,this._retryAfterMs=0,this._teardown(),this._host.requestUpdate();return}if(this._attachReadyListener(this._hass.connection??null),!this._data&&!this._loading){if(Date.now()<this._retryAfterMs){let n=this._hass.connection??null,o=this._options.getParams();if(n===this._connection&&we(this._lastParams,o))return;this._retryAfterMs=0}this.sync(!1);return}if(this.sync(!1)||this._loading||this.isSubscribed)return;let r=this._options.getWatchKey();r!==this._lastWatchKey&&(this._lastWatchKey=r,this.refresh())}sync(e=!1){if(!this._hass)return!1;let t=this._options.getParams(),r=!we(this._lastParams,t);if(r&&(this._lastParams={...t}),!this._connected)return!1;let o=(this._hass.connection??null)!==this._connection,s=typeof this._hass.connection?.subscribeMessage=="function"||typeof this._hass.callWS=="function";if(!this._data&&s&&(this._loading=!0,this._host.requestUpdate()),!r&&!o){if(this._state==="subscribed"||this._state==="subscribing")return!1;if(this._state==="fallback"&&(this._fallbackInFlight||Date.now()<this._retryAfterMs))return e&&this.refresh(),!1}return this._start(this._hass,t),!0}async refresh(){if(!this._hass||!this._lastParams||typeof this._hass.callWS!="function")return;let e=this._gen,t=++this._refreshSeq;try{let r=await this._hass.callWS({type:this._options.fallbackType,...this._lastParams});e===this._gen&&t===this._refreshSeq&&this._connected&&this._applyData(r)}catch(r){e===this._gen&&t===this._refreshSeq&&this._connected&&this._handleError(r)}}resetForConfig(e,t=!1,r){e&&(this._data=null,this._clockOffsetMs=0),this._lastWatchKey="",this._error=null,this._retryAfterMs=0;let n=r?.resync??!0;this._hass&&n&&this.sync(t),this._host.requestUpdate()}invalidateWatchKey(){this._lastWatchKey=""}async _start(e,t){this._teardown();let r=this._gen;this._connection=e.connection??null,this._attachReadyListener(this._connection);let n=null,o=e.connection?.subscribeMessage;if(typeof o=="function"){this._state="subscribing";try{let a=await o.call(e.connection,p=>{r!==this._gen||!this._connected||this._applyData(p)},{type:this._options.subscribeType,...t});if(r!==this._gen||!this._connected){this._safeUnsub(a);return}this._unsub=a,this._state="subscribed",this._retryAfterMs=0;return}catch(a){if(r!==this._gen||!this._connected)return;n=a}}if(this._state="fallback",typeof e.callWS!="function"){this._retryAfterMs=Date.now()+this._cooldownMs(),n!==null&&this._handleError(n);return}this._fallbackInFlight=!0;let s=++this._fallbackSeq,l=++this._refreshSeq;try{let a=await e.callWS({type:this._options.fallbackType,...t});r===this._gen&&l===this._refreshSeq&&this._connected&&this._applyData(a)}catch(a){r===this._gen&&l===this._refreshSeq&&this._connected&&this._handleError(a)}finally{r===this._gen&&s===this._fallbackSeq&&(this._fallbackInFlight=!1)}}};var re={en:{retry:"Retry",cancel:"Cancel",close:"Close",loading:"Loading\u2026",unavailable:"Unavailable",unknown:"Unknown",open_details:"Open details",no_units:"No Meltem units configured.",unit_not_found:"Meltem unit not found.",m3h_unit:"m\xB3/h",supply:"Supply",extract:"Extract",balanced:"Balanced",pending:"Sending\u2026",confirmed:"Confirmed",mismatch:"Readback mismatch",unconfirmed:"Unconfirmed",unverifiable:"Not verifiable during intensive",failed:"Command failed",airflow:"Airflow",outdoor_air:"Outdoor",exhaust:"Exhaust",room:"Room",humidity:"Humidity",co2:"CO\u2082",voc:"VOC",hrv:"HRV",mode_manual:"Manual",mode_off:"Off",mode_automatic:"Auto",mode_unbalanced:"Unbalanced",intensive:"Intensive",preset_low:"Low",preset_medium:"Medium",preset_high:"High",quick_mode:"Quick mode",sensor_control:"Sensor control",active:"Active",optional:"Optional",waiting:"Waiting",gateway_offline:"Gateway offline",outdoor_temp_chip:"Outdoor {temp}",open_room:"Open room view: {unit}",rooms_count:"{count} rooms",rooms_count_one:"1 room",dehumidify_possible:"Drying possible",dehumidify_tooltip_yes:"Supply air ({supply} g/m\xB3) is drier than room air ({extract} g/m\xB3).",dehumidify_tooltip_no:"Supply air ({supply} g/m\xB3) carries at least as much moisture as room air ({extract} g/m\xB3).",hrv_spread_small:"Indoor\u2013outdoor temperature spread is below 2 \xB0C for a reliable efficiency ratio.",filter_days:"Filter: {days} d",balance_delta:"Balance {delta}",heat_recovery:"Heat recovery",heat_loss:"Heat loss",temp_gain:"Temp. gain (\u0394T)",temp_cooling:"Cooling (\u0394T)",error_partial_write:"{unit} failed ({reason}). Already updated: {updated_units}.",cross_vent_active:"Cross-ventilation active",cross_vent_flow:"{supply_units} ({supply_flow} m\xB3/h) \u2192 {extract_units} ({extract_flow} m\xB3/h)",cross_vent_return_sensor:"Sensor auto",toast_sensor_sent:"Sensor control sent to all units",toast_sensor_sent_partial:"Sensor control sent to {count}/{total} units",toast_sensor_already_active:"Sensor control is already active",toast_sensor_mixed:"Sensor control sent to {sensor_count} unit(s); balanced ({value} m\xB3/h) sent to {plain_count} plain unit(s)",field_external_input_level:"Trigger level",field_external_input_on_delay:"On delay",field_external_input_run_on:"Run-on time"},de:{retry:"Erneut versuchen",cancel:"Abbrechen",close:"Schlie\xDFen",loading:"Wird geladen\u2026",unavailable:"Nicht verf\xFCgbar",unknown:"Unbekannt",open_details:"Details \xF6ffnen",no_units:"Keine Meltem-Ger\xE4te eingerichtet.",unit_not_found:"Meltem-Ger\xE4t nicht gefunden.",m3h_unit:"m\xB3/h",supply:"Zuluft",extract:"Abluft",balanced:"Ausgeglichen",pending:"Wird gesendet\u2026",confirmed:"Best\xE4tigt",mismatch:"Abweichende R\xFCckmeldung",unconfirmed:"Unbest\xE4tigt",unverifiable:"Bei Intensiv nicht pr\xFCfbar",failed:"Befehl fehlgeschlagen",airflow:"Luftstrom",outdoor_air:"Au\xDFenluft",exhaust:"Fortluft",room:"Raum",humidity:"Feuchte",co2:"CO\u2082",voc:"VOC",hrv:"WRG",mode_manual:"Manuell",mode_off:"Aus",mode_automatic:"Auto",mode_unbalanced:"Unbalanciert",intensive:"Intensiv",preset_low:"Niedrig",preset_medium:"Mittel",preset_high:"Hoch",quick_mode:"Schnellmodus",sensor_control:"Sensorregelung",active:"Aktiv",optional:"Optional",waiting:"Wartet",gateway_offline:"Gateway getrennt",outdoor_temp_chip:"Au\xDFen {temp}",open_room:"Raumansicht \xF6ffnen: {unit}",rooms_count:"{count} R\xE4ume",rooms_count_one:"1 Raum",dehumidify_possible:"Entfeuchtung m\xF6glich",dehumidify_tooltip_yes:"Zuluft ({supply}\xA0g/m\xB3) ist trockener als Raumluft ({extract}\xA0g/m\xB3).",dehumidify_tooltip_no:"Zuluft ({supply}\xA0g/m\xB3) enth\xE4lt mindestens so viel Feuchte wie Raumluft ({extract}\xA0g/m\xB3).",hrv_spread_small:"Temperaturdifferenz zwischen innen und au\xDFen unter 2\xA0\xB0C f\xFCr eine stabile Berechnung.",filter_days:"Filter: {days}\xA0T.",balance_delta:"Bilanz {delta}",heat_recovery:"W\xE4rmer\xFCckgewinnung",heat_loss:"W\xE4rmeverlust",temp_gain:"Temp.-Gewinn (\u0394T)",temp_cooling:"K\xFChlung (\u0394T)",error_partial_write:"{unit} fehlgeschlagen ({reason}). Bereits aktualisiert: {updated_units}.",cross_vent_active:"Querl\xFCftung aktiv",cross_vent_flow:"{supply_units} ({supply_flow}\xA0m\xB3/h) \u2192 {extract_units} ({extract_flow}\xA0m\xB3/h)",cross_vent_return_sensor:"Sensor-Automatik",toast_sensor_sent:"Sensorregelung an alle Ger\xE4te gesendet",toast_sensor_sent_partial:"Sensorregelung an {count}/{total} Ger\xE4te gesendet",toast_sensor_already_active:"Sensorregelung ist bereits aktiv",toast_sensor_mixed:"Sensorregelung an {sensor_count} Ger\xE4t(e), ausgeglichen ({value}\xA0m\xB3/h) an {plain_count} Basisger\xE4t(e) gesendet",field_external_input_level:"Schaltstufe",field_external_input_on_delay:"Einschaltverz\xF6gerung",field_external_input_run_on:"Nachlaufzeit"}};var Nt=35,zt="meltem-climate-chart-select-unit",Ie=new Set(["humidity_control","co2_control","automatic"]);function De(i){return typeof i=="string"&&Ie.has(i)}function Ht(i,e,t,r,n){let o=e!==null?B(e,1,r):"\u2014",s=t!==null?B(t,1,r):"\u2014";return(n??We(re,r,i===!0?"dehumidify_tooltip_yes":"dehumidify_tooltip_no")).replaceAll("{supply}",o).replaceAll("{extract}",s)}function It(i){return!!(i.operation_mode_entity_id&&i.default_sensor_mode)}function Dt(i,e){let t=[],r=[],n=Number.isFinite(e)&&e>0?Math.round(e):1;for(let o of i){if(!o.available)continue;if(o.operation_mode_entity_id&&o.default_sensor_mode){De(o.operation_mode)||t.push({entityId:o.operation_mode_entity_id,unitName:o.name,option:o.default_sensor_mode});continue}if(!o.device_id)continue;if(!(o.supply_air_flow!==null&&o.extract_air_flow!==null&&o.supply_air_flow===o.extract_air_flow)){let l=Number.isFinite(o.max_airflow)&&o.max_airflow>0?Math.round(o.max_airflow):100;r.push({deviceId:o.device_id,unitName:o.name,airflow:Math.min(l,n)})}}return{sensorTargets:t,plainBalancedTargets:r}}function Wt(i,e,t){return ne(i,e,t)}function Se(i){return U(i)?"de":"en"}function We(i,e,t,r){let n=i[Se(e)][t];if(r)for(let[o,s]of Object.entries(r))n=n.replaceAll(`{${o}}`,String(s));return n}function je(i,e){return i[Se(e)]}function Ke(i,e){e&&i.dispatchEvent(new CustomEvent("hass-more-info",{detail:{entityId:e},bubbles:!0,composed:!0}))}function Be(i,e){let t=e.trim();if(!t)return i||"/";if(t.startsWith("/"))return`/${t.replace(/^\/+/,"")}`;let n=(i||"").replace(/\/+$/,"").split("/").filter(Boolean);return n.length>=2?`/${n.slice(0,-1).join("/")}/${t}`:n.length===1?`/${n[0]}/${t}`:`/${t}`}function jt(i){if(!i||typeof window>"u")return;let e=Be(window.location?.pathname??"",i);window.history&&typeof window.history.pushState=="function"&&window.history.pushState(null,"",e),window.dispatchEvent(new CustomEvent("location-changed",{detail:{replace:!1}}))}async function Kt(i,e,t,r={},n){if(typeof i.callService=="function"){n?await i.callService(e,t,r,n):await i.callService(e,t,r);return}if(typeof i.callWS=="function"){let o={type:"call_service",domain:e,service:t,service_data:r};n&&(o.target=n),await i.callWS(o);return}throw new Error(`Unable to call Home Assistant service ${e}.${t}`)}function qe(i,e,t){return R`
    <div class="mv-error-box" role="alert">
      <span class="mv-error-msg">
        <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
        <span>${i}</span>
      </span>
      <button type="button" class="mv-retry-btn" @click=${t}>
        <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
        <span>${e}</span>
      </button>
    </div>
  `}function Yt(i,e,t){return i?qe(i,e,t):d}function Gt(i,e="mdi:information-outline"){return R`
    <div class="mv-empty-state">
      <ha-icon icon=${e} aria-hidden="true"></ha-icon>
      <span>${i}</span>
    </div>
  `}function Jt(i,e){return R`
    <div class="mv-skeleton" aria-busy="true" aria-label=${e||d}>
      ${i.map((t,r)=>R`<div
            class="mv-skel-box"
            style=${r===0&&i.length>1?`height:${t}px;width:45%`:`height:${t}px`}
          ></div>`)}
    </div>
  `}export{u as a,R as b,Ve as c,y as d,d as e,Ye as f,k as g,Ne as h,ut as i,mt as j,ft as k,vt as l,gt as m,bt as n,_t as o,xt as p,yt as q,wt as r,kt as s,te as t,$e as u,re as v,Nt as w,zt as x,De as y,Ht as z,It as A,Dt as B,Wt as C,We as D,je as E,Ke as F,Be as G,jt as H,Kt as I,qe as J,Yt as K,Gt as L,Jt as M};
