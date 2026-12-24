// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as P,b as ie,c as V}from"./chunk-NDTPOFRI.js";var Y=globalThis,oe=t=>t,N=Y.trustedTypes,se=N?N.createPolicy("lit-html",{createHTML:t=>t}):void 0,G="$lit$",v=`lit$${Math.random().toFixed(9).slice(2)}$`,J="?"+v,Re=`<${J}>`,x=document,E=()=>x.createComment(""),T=t=>t===null||typeof t!="object"&&typeof t!="function",Z=Array.isArray,ue=t=>Z(t)||typeof t?.[Symbol.iterator]=="function",F=`[ 	
\f\r]`,A=/<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g,ae=/-->/g,le=/>/g,_=RegExp(`>|${F}(?:([^\\s"'>=/]+)(${F}*=${F}*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`,"g"),ce=/'/g,de=/"/g,he=/^(?:script|style|textarea|title)$/i,Q=t=>(e,...r)=>({_$litType$:t,strings:e,values:r}),p=Q(1),Ze=Q(2),Qe=Q(3),w=Symbol.for("lit-noChange"),c=Symbol.for("lit-nothing"),pe=new WeakMap,y=x.createTreeWalker(x,129);function me(t,e){if(!Z(t)||!t.hasOwnProperty("raw"))throw Error("invalid template strings array");return se!==void 0?se.createHTML(e):e}var fe=(t,e)=>{let r=t.length-1,n=[],i,o=e===2?"<svg>":e===3?"<math>":"",s=A;for(let l=0;l<r;l++){let a=t[l],u,h,d=-1,f=0;for(;f<a.length&&(s.lastIndex=f,h=s.exec(a),h!==null);)f=s.lastIndex,s===A?h[1]==="!--"?s=ae:h[1]!==void 0?s=le:h[2]!==void 0?(he.test(h[2])&&(i=RegExp("</"+h[2],"g")),s=_):h[3]!==void 0&&(s=_):s===_?h[0]===">"?(s=i??A,d=-1):h[1]===void 0?d=-2:(d=s.lastIndex-h[2].length,u=h[1],s=h[3]===void 0?_:h[3]==='"'?de:ce):s===de||s===ce?s=_:s===ae||s===le?s=A:(s=_,i=void 0);let b=s===_&&t[l+1].startsWith("/>")?" ":"";o+=s===A?a+Re:d>=0?(n.push(u),a.slice(0,d)+G+a.slice(d)+v+b):a+v+(d===-2?l:b)}return[me(t,o+(t[r]||"<?>")+(e===2?"</svg>":e===3?"</math>":"")),n]},R=class t{constructor({strings:e,_$litType$:r},n){let i;this.parts=[];let o=0,s=0,l=e.length-1,a=this.parts,[u,h]=fe(e,r);if(this.el=t.createElement(u,n),y.currentNode=this.el.content,r===2||r===3){let d=this.el.content.firstChild;d.replaceWith(...d.childNodes)}for(;(i=y.nextNode())!==null&&a.length<l;){if(i.nodeType===1){if(i.hasAttributes())for(let d of i.getAttributeNames())if(d.endsWith(G)){let f=h[s++],b=i.getAttribute(d).split(v),U=/([.?@])?(.*)/.exec(f);a.push({type:1,index:o,name:U[2],strings:b,ctor:U[1]==="."?z:U[1]==="?"?I:U[1]==="@"?D:S}),i.removeAttribute(d)}else d.startsWith(v)&&(a.push({type:6,index:o}),i.removeAttribute(d));if(he.test(i.tagName)){let d=i.textContent.split(v),f=d.length-1;if(f>0){i.textContent=N?N.emptyScript:"";for(let b=0;b<f;b++)i.append(d[b],E()),y.nextNode(),a.push({type:2,index:++o});i.append(d[f],E())}}}else if(i.nodeType===8)if(i.data===J)a.push({type:2,index:o});else{let d=-1;for(;(d=i.data.indexOf(v,d+1))!==-1;)a.push({type:7,index:o}),d+=v.length-1}o++}}static createElement(e,r){let n=x.createElement("template");return n.innerHTML=e,n}};function $(t,e,r=t,n){if(e===w)return e;let i=n!==void 0?r._$Co?.[n]:r._$Cl,o=T(e)?void 0:e._$litDirective$;return i?.constructor!==o&&(i?._$AO?.(!1),o===void 0?i=void 0:(i=new o(t),i._$AT(t,r,n)),n!==void 0?(r._$Co??=[])[n]=i:r._$Cl=i),i!==void 0&&(e=$(t,i._$AS(t,e.values),i,n)),e}var H=class{constructor(e,r){this._$AV=[],this._$AN=void 0,this._$AD=e,this._$AM=r}get parentNode(){return this._$AM.parentNode}get _$AU(){return this._$AM._$AU}u(e){let{el:{content:r},parts:n}=this._$AD,i=(e?.creationScope??x).importNode(r,!0);y.currentNode=i;let o=y.nextNode(),s=0,l=0,a=n[0];for(;a!==void 0;){if(s===a.index){let u;a.type===2?u=new k(o,o.nextSibling,this,e):a.type===1?u=new a.ctor(o,a.name,a.strings,this,e):a.type===6&&(u=new W(o,this,e)),this._$AV.push(u),a=n[++l]}s!==a?.index&&(o=y.nextNode(),s++)}return y.currentNode=x,i}p(e){let r=0;for(let n of this._$AV)n!==void 0&&(n.strings!==void 0?(n._$AI(e,n,r),r+=n.strings.length-2):n._$AI(e[r])),r++}},k=class t{get _$AU(){return this._$AM?._$AU??this._$Cv}constructor(e,r,n,i){this.type=2,this._$AH=c,this._$AN=void 0,this._$AA=e,this._$AB=r,this._$AM=n,this.options=i,this._$Cv=i?.isConnected??!0}get parentNode(){let e=this._$AA.parentNode,r=this._$AM;return r!==void 0&&e?.nodeType===11&&(e=r.parentNode),e}get startNode(){return this._$AA}get endNode(){return this._$AB}_$AI(e,r=this){e=$(this,e,r),T(e)?e===c||e==null||e===""?(this._$AH!==c&&this._$AR(),this._$AH=c):e!==this._$AH&&e!==w&&this._(e):e._$litType$!==void 0?this.$(e):e.nodeType!==void 0?this.T(e):ue(e)?this.k(e):this._(e)}O(e){return this._$AA.parentNode.insertBefore(e,this._$AB)}T(e){this._$AH!==e&&(this._$AR(),this._$AH=this.O(e))}_(e){this._$AH!==c&&T(this._$AH)?this._$AA.nextSibling.data=e:this.T(x.createTextNode(e)),this._$AH=e}$(e){let{values:r,_$litType$:n}=e,i=typeof n=="number"?this._$AC(e):(n.el===void 0&&(n.el=R.createElement(me(n.h,n.h[0]),this.options)),n);if(this._$AH?._$AD===i)this._$AH.p(r);else{let o=new H(i,this),s=o.u(this.options);o.p(r),this.T(s),this._$AH=o}}_$AC(e){let r=pe.get(e.strings);return r===void 0&&pe.set(e.strings,r=new R(e)),r}k(e){Z(this._$AH)||(this._$AH=[],this._$AR());let r=this._$AH,n,i=0;for(let o of e)i===r.length?r.push(n=new t(this.O(E()),this.O(E()),this,this.options)):n=r[i],n._$AI(o),i++;i<r.length&&(this._$AR(n&&n._$AB.nextSibling,i),r.length=i)}_$AR(e=this._$AA.nextSibling,r){for(this._$AP?.(!1,!0,r);e!==this._$AB;){let n=oe(e).nextSibling;oe(e).remove(),e=n}}setConnected(e){this._$AM===void 0&&(this._$Cv=e,this._$AP?.(e))}},S=class{get tagName(){return this.element.tagName}get _$AU(){return this._$AM._$AU}constructor(e,r,n,i,o){this.type=1,this._$AH=c,this._$AN=void 0,this.element=e,this.name=r,this._$AM=i,this.options=o,n.length>2||n[0]!==""||n[1]!==""?(this._$AH=Array(n.length-1).fill(new String),this.strings=n):this._$AH=c}_$AI(e,r=this,n,i){let o=this.strings,s=!1;if(o===void 0)e=$(this,e,r,0),s=!T(e)||e!==this._$AH&&e!==w,s&&(this._$AH=e);else{let l=e,a,u;for(e=o[0],a=0;a<o.length-1;a++)u=$(this,l[n+a],r,a),u===w&&(u=this._$AH[a]),s||=!T(u)||u!==this._$AH[a],u===c?e=c:e!==c&&(e+=(u??"")+o[a+1]),this._$AH[a]=u}s&&!i&&this.j(e)}j(e){e===c?this.element.removeAttribute(this.name):this.element.setAttribute(this.name,e??"")}},z=class extends S{constructor(){super(...arguments),this.type=3}j(e){this.element[this.name]=e===c?void 0:e}},I=class extends S{constructor(){super(...arguments),this.type=4}j(e){this.element.toggleAttribute(this.name,!!e&&e!==c)}},D=class extends S{constructor(e,r,n,i,o){super(e,r,n,i,o),this.type=5}_$AI(e,r=this){if((e=$(this,e,r,0)??c)===w)return;let n=this._$AH,i=e===c&&n!==c||e.capture!==n.capture||e.once!==n.once||e.passive!==n.passive,o=e!==c&&(n===c||i);i&&this.element.removeEventListener(this.name,this,n),o&&this.element.addEventListener(this.name,this,e),this._$AH=e}handleEvent(e){typeof this._$AH=="function"?this._$AH.call(this.options?.host??this.element,e):this._$AH.handleEvent(e)}},W=class{constructor(e,r,n){this.element=e,this.type=6,this._$AN=void 0,this._$AM=r,this.options=n}get _$AU(){return this._$AM._$AU}_$AI(e){$(this,e)}},Xe={M:G,P:v,A:J,C:1,L:fe,R:H,D:ue,V:$,I:k,H:S,N:I,U:D,B:z,F:W},Me=Y.litHtmlPolyfillSupport;Me?.(R,k),(Y.litHtmlVersions??=[]).push("3.3.3");var ve=(t,e,r)=>{let n=r?.renderBefore??e,i=n._$litPart$;if(i===void 0){let o=r?.renderBefore??null;n._$litPart$=i=new k(e.insertBefore(E(),o),o,void 0,r??{})}return i._$AI(t),i};var K=globalThis,B=K.ShadowRoot&&(K.ShadyCSS===void 0||K.ShadyCSS.nativeShadow)&&"adoptedStyleSheets"in Document.prototype&&"replace"in CSSStyleSheet.prototype,X=Symbol(),ge=new WeakMap,M=class{constructor(e,r,n){if(this._$cssResult$=!0,n!==X)throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");this.cssText=e,this.t=r}get styleSheet(){let e=this.o,r=this.t;if(B&&e===void 0){let n=r!==void 0&&r.length===1;n&&(e=ge.get(r)),e===void 0&&((this.o=e=new CSSStyleSheet).replaceSync(this.cssText),n&&ge.set(r,e))}return e}toString(){return this.cssText}},be=t=>new M(typeof t=="string"?t:t+"",void 0,X),m=(t,...e)=>{let r=t.length===1?t[0]:e.reduce((n,i,o)=>n+(s=>{if(s._$cssResult$===!0)return s.cssText;if(typeof s=="number")return s;throw Error("Value passed to 'css' function must be a 'css' function result: "+s+". Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.")})(i)+t[o+1],t[0]);return new M(r,t,X)},_e=(t,e)=>{if(B)t.adoptedStyleSheets=e.map(r=>r instanceof CSSStyleSheet?r:r.styleSheet);else for(let r of e){let n=document.createElement("style"),i=K.litNonce;i!==void 0&&n.setAttribute("nonce",i),n.textContent=r.cssText,t.appendChild(n)}},ee=B?t=>t:t=>t instanceof CSSStyleSheet?(e=>{let r="";for(let n of e.cssRules)r+=n.cssText;return be(r)})(t):t;var{is:Oe,defineProperty:Le,getOwnPropertyDescriptor:Ue,getOwnPropertyNames:Pe,getOwnPropertySymbols:Ne,getPrototypeOf:He}=Object,j=globalThis,ye=j.trustedTypes,ze=ye?ye.emptyScript:"",Ie=j.reactiveElementPolyfillSupport,O=(t,e)=>t,te={toAttribute(t,e){switch(e){case Boolean:t=t?ze:null;break;case Object:case Array:t=t==null?t:JSON.stringify(t)}return t},fromAttribute(t,e){let r=t;switch(e){case Boolean:r=t!==null;break;case Number:r=t===null?null:Number(t);break;case Object:case Array:try{r=JSON.parse(t)}catch{r=null}}return r}},we=(t,e)=>!Oe(t,e),xe={attribute:!0,type:String,converter:te,reflect:!1,useDefault:!1,hasChanged:we};Symbol.metadata??=Symbol("metadata"),j.litPropertyMetadata??=new WeakMap;var g=class extends HTMLElement{static addInitializer(e){this._$Ei(),(this.l??=[]).push(e)}static get observedAttributes(){return this.finalize(),this._$Eh&&[...this._$Eh.keys()]}static createProperty(e,r=xe){if(r.state&&(r.attribute=!1),this._$Ei(),this.prototype.hasOwnProperty(e)&&((r=Object.create(r)).wrapped=!0),this.elementProperties.set(e,r),!r.noAccessor){let n=Symbol(),i=this.getPropertyDescriptor(e,n,r);i!==void 0&&Le(this.prototype,e,i)}}static getPropertyDescriptor(e,r,n){let{get:i,set:o}=Ue(this.prototype,e)??{get(){return this[r]},set(s){this[r]=s}};return{get:i,set(s){let l=i?.call(this);o?.call(this,s),this.requestUpdate(e,l,n)},configurable:!0,enumerable:!0}}static getPropertyOptions(e){return this.elementProperties.get(e)??xe}static _$Ei(){if(this.hasOwnProperty(O("elementProperties")))return;let e=He(this);e.finalize(),e.l!==void 0&&(this.l=[...e.l]),this.elementProperties=new Map(e.elementProperties)}static finalize(){if(this.hasOwnProperty(O("finalized")))return;if(this.finalized=!0,this._$Ei(),this.hasOwnProperty(O("properties"))){let r=this.properties,n=[...Pe(r),...Ne(r)];for(let i of n)this.createProperty(i,r[i])}let e=this[Symbol.metadata];if(e!==null){let r=litPropertyMetadata.get(e);if(r!==void 0)for(let[n,i]of r)this.elementProperties.set(n,i)}this._$Eh=new Map;for(let[r,n]of this.elementProperties){let i=this._$Eu(r,n);i!==void 0&&this._$Eh.set(i,r)}this.elementStyles=this.finalizeStyles(this.styles)}static finalizeStyles(e){let r=[];if(Array.isArray(e)){let n=new Set(e.flat(1/0).reverse());for(let i of n)r.unshift(ee(i))}else e!==void 0&&r.push(ee(e));return r}static _$Eu(e,r){let n=r.attribute;return n===!1?void 0:typeof n=="string"?n:typeof e=="string"?e.toLowerCase():void 0}constructor(){super(),this._$Ep=void 0,this.isUpdatePending=!1,this.hasUpdated=!1,this._$Em=null,this._$Ev()}_$Ev(){this._$ES=new Promise(e=>this.enableUpdating=e),this._$AL=new Map,this._$E_(),this.requestUpdate(),this.constructor.l?.forEach(e=>e(this))}addController(e){(this._$EO??=new Set).add(e),this.renderRoot!==void 0&&this.isConnected&&e.hostConnected?.()}removeController(e){this._$EO?.delete(e)}_$E_(){let e=new Map,r=this.constructor.elementProperties;for(let n of r.keys())this.hasOwnProperty(n)&&(e.set(n,this[n]),delete this[n]);e.size>0&&(this._$Ep=e)}createRenderRoot(){let e=this.shadowRoot??this.attachShadow(this.constructor.shadowRootOptions);return _e(e,this.constructor.elementStyles),e}connectedCallback(){this.renderRoot??=this.createRenderRoot(),this.enableUpdating(!0),this._$EO?.forEach(e=>e.hostConnected?.())}enableUpdating(e){}disconnectedCallback(){this._$EO?.forEach(e=>e.hostDisconnected?.())}attributeChangedCallback(e,r,n){this._$AK(e,n)}_$ET(e,r){let n=this.constructor.elementProperties.get(e),i=this.constructor._$Eu(e,n);if(i!==void 0&&n.reflect===!0){let o=(n.converter?.toAttribute!==void 0?n.converter:te).toAttribute(r,n.type);this._$Em=e,o==null?this.removeAttribute(i):this.setAttribute(i,o),this._$Em=null}}_$AK(e,r){let n=this.constructor,i=n._$Eh.get(e);if(i!==void 0&&this._$Em!==i){let o=n.getPropertyOptions(i),s=typeof o.converter=="function"?{fromAttribute:o.converter}:o.converter?.fromAttribute!==void 0?o.converter:te;this._$Em=i;let l=s.fromAttribute(r,o.type);this[i]=l??this._$Ej?.get(i)??l,this._$Em=null}}requestUpdate(e,r,n,i=!1,o){if(e!==void 0){let s=this.constructor;if(i===!1&&(o=this[e]),n??=s.getPropertyOptions(e),!((n.hasChanged??we)(o,r)||n.useDefault&&n.reflect&&o===this._$Ej?.get(e)&&!this.hasAttribute(s._$Eu(e,n))))return;this.C(e,r,n)}this.isUpdatePending===!1&&(this._$ES=this._$EP())}C(e,r,{useDefault:n,reflect:i,wrapped:o},s){n&&!(this._$Ej??=new Map).has(e)&&(this._$Ej.set(e,s??r??this[e]),o!==!0||s!==void 0)||(this._$AL.has(e)||(this.hasUpdated||n||(r=void 0),this._$AL.set(e,r)),i===!0&&this._$Em!==e&&(this._$Eq??=new Set).add(e))}async _$EP(){this.isUpdatePending=!0;try{await this._$ES}catch(r){Promise.reject(r)}let e=this.scheduleUpdate();return e!=null&&await e,!this.isUpdatePending}scheduleUpdate(){return this.performUpdate()}performUpdate(){if(!this.isUpdatePending)return;if(!this.hasUpdated){if(this.renderRoot??=this.createRenderRoot(),this._$Ep){for(let[i,o]of this._$Ep)this[i]=o;this._$Ep=void 0}let n=this.constructor.elementProperties;if(n.size>0)for(let[i,o]of n){let{wrapped:s}=o,l=this[i];s!==!0||this._$AL.has(i)||l===void 0||this.C(i,void 0,o,l)}}let e=!1,r=this._$AL;try{e=this.shouldUpdate(r),e?(this.willUpdate(r),this._$EO?.forEach(n=>n.hostUpdate?.()),this.update(r)):this._$EM()}catch(n){throw e=!1,this._$EM(),n}e&&this._$AE(r)}willUpdate(e){}_$AE(e){this._$EO?.forEach(r=>r.hostUpdated?.()),this.hasUpdated||(this.hasUpdated=!0,this.firstUpdated(e)),this.updated(e)}_$EM(){this._$AL=new Map,this.isUpdatePending=!1}get updateComplete(){return this.getUpdateComplete()}getUpdateComplete(){return this._$ES}shouldUpdate(e){return!0}update(e){this._$Eq&&=this._$Eq.forEach(r=>this._$ET(r,this[r])),this._$EM()}updated(e){}firstUpdated(e){}};g.elementStyles=[],g.shadowRootOptions={mode:"open"},g[O("elementProperties")]=new Map,g[O("finalized")]=new Map,Ie?.({ReactiveElement:g}),(j.reactiveElementVersions??=[]).push("2.1.2");var re=globalThis,C=class extends g{constructor(){super(...arguments),this.renderOptions={host:this},this._$Do=void 0}createRenderRoot(){let e=super.createRenderRoot();return this.renderOptions.renderBefore??=e.firstChild,e}update(e){let r=this.render();this.hasUpdated||(this.renderOptions.isConnected=this.isConnected),super.update(e),this._$Do=ve(r,this.renderRoot,this.renderOptions)}connectedCallback(){super.connectedCallback(),this._$Do?.setConnected(!0)}disconnectedCallback(){super.disconnectedCallback(),this._$Do?.setConnected(!1)}render(){return w}};C._$litElement$=!0,C.finalized=!0,re.litElementHydrateSupport?.({LitElement:C});var De=re.litElementPolyfillSupport;De?.({LitElement:C});(re.litElementVersions??=[]).push("4.2.2");function We(t){t?.unref?.()}var bt=m`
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
`,_t=m`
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
`,yt=m`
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
`,xt=m`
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
`,wt=m`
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
`,$t=m`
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
`,St=m`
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
`,kt=m`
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
`,Ct=m`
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
`,At=m`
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
`,Et=m`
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
`,Tt=m`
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

  .mv-disclosure-btn:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: -2px;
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
`,Rt=m`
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
`;function Ke(t){return P(t)?"Unbekannter Fehler":"Unknown error"}function q(t,e,r){let n=e??Ke(r);if(t instanceof Error)return t.message.trim()||t.name||n;if(typeof t=="string")return t.trim()||n;if(t&&typeof t=="object"){let i=t;if(typeof i.message=="string"&&i.message.trim())return i.message.trim();let o=i.error;if(o&&typeof o=="object"){let s=o.message;if(typeof s=="string"&&s.trim())return s.trim()}if(typeof o=="string"&&o.trim())return o.trim();if(typeof i.code=="string"&&i.code.trim())return i.code.trim();try{let s=JSON.stringify(t);if(s&&s!=="{}")return s}catch{}}return n}var Be=3e4;function $e(t,e){if(!t)return!1;let r=Object.keys(t),n=Object.keys(e);if(r.length!==n.length)return!1;for(let i=0;i<r.length;i+=1){let o=r[i];if(!Object.hasOwn(e,o))return!1;let s=t[o],l=e[o];if(s!==l&&!(typeof s=="object"&&s!==null&&typeof l=="object"&&l!==null&&JSON.stringify(s)===JSON.stringify(l)))return!1}return!0}var Se=class{constructor(e,r){this._hass=null;this._connection=null;this._readyConn=null;this._unsub=null;this._data=null;this._loading=!1;this._error=null;this._state="idle";this._fallbackInFlight=!1;this._retryAfterMs=0;this._clockOffsetMs=0;this._lastWatchKey="";this._lastParams=null;this._gen=0;this._refreshSeq=0;this._fallbackSeq=0;this._onConnectionReady=()=>{!this._connected||!this._hass||(this._error||this._state==="fallback"||this._state==="idle")&&(this._retryAfterMs=0,this.sync(!1))};this.retry=()=>{this._error=null,this._retryAfterMs=0,this._lastParams=null,this._lastWatchKey="",this._teardown();let e=this._loading;this.sync(!1),e===this._loading&&this._host.requestUpdate()};this._host=e,this._options=r,this._connected=typeof Element<"u"&&e instanceof Element?e.isConnected:!0,e.addController(this)}get hass(){return this._hass}get data(){return this._data}get loading(){return this._loading}get error(){return this._error}get isSubscribed(){return this._state==="subscribed"}get retryAfterMs(){return this._retryAfterMs}get clockOffsetMs(){return this._clockOffsetMs}serverNowMs(e=Date.now()){return e+this._clockOffsetMs}_cooldownMs(){return this._options.retryCooldownMs??Be}_detachReadyListener(){this._readyConn&&typeof this._readyConn.removeEventListener=="function"&&this._readyConn.removeEventListener("ready",this._onConnectionReady),this._readyConn=null}_attachReadyListener(e){this._readyConn!==e&&(this._detachReadyListener(),e&&typeof e.addEventListener=="function"&&(e.addEventListener("ready",this._onConnectionReady),this._readyConn=e))}_safeUnsub(e){if(e)try{Promise.resolve(e()).catch(()=>{})}catch{}}_teardown(){this._gen+=1,this._state="idle",this._connection=null,this._detachReadyListener(),this._fallbackInFlight=!1;let e=this._unsub;this._unsub=null,this._safeUnsub(e)}_applyData(e){let r=Date.now(),n=e&&typeof e=="object"&&"server_now_utc"in e?e.server_now_utc:void 0,i=typeof n=="string"?Date.parse(n):Number.NaN;this._clockOffsetMs=Number.isFinite(i)?i-r:0,this._data=e,this._loading=!1,this._error=null,this._retryAfterMs=this._state==="fallback"?r+this._cooldownMs():0,this._options.onData?.(e,r),this._lastWatchKey=this._options.getWatchKey(),this._host.requestUpdate()}_handleError(e){this._loading=!1;let r=this._hass?.locale?.language??this._hass?.language;this._error=q(e,void 0,r),this._retryAfterMs=Date.now()+this._cooldownMs(),this._host.requestUpdate()}hostConnected(){this._connected=!0,this._hass&&(this._attachReadyListener(this._hass.connection??null),this.sync(!1))}hostDisconnected(){this._connected=!1,this._loading=!1,this._retryAfterMs=0,this._teardown()}setHass(e){if(this._hass=e||null,!this._hass){this._lastParams=null,this._lastWatchKey="",this._loading=!1,this._retryAfterMs=0,this._teardown(),this._host.requestUpdate();return}if(this._attachReadyListener(this._hass.connection??null),!this._data&&!this._loading){if(Date.now()<this._retryAfterMs){let i=this._hass.connection??null,o=this._options.getParams();if(i===this._connection&&$e(this._lastParams,o))return;this._retryAfterMs=0}this.sync(!1);return}if(this.sync(!1)||this._loading||this.isSubscribed)return;let n=this._options.getWatchKey();n!==this._lastWatchKey&&(this._lastWatchKey=n,this.refresh())}sync(e=!1){if(!this._hass)return!1;let r=this._options.getParams(),n=!$e(this._lastParams,r);if(n&&(this._lastParams={...r}),!this._connected)return!1;let o=(this._hass.connection??null)!==this._connection,s=typeof this._hass.connection?.subscribeMessage=="function"||typeof this._hass.callWS=="function";if(!this._data&&s&&(this._loading=!0,this._host.requestUpdate()),!n&&!o){if(this._state==="subscribed"||this._state==="subscribing")return!1;if(this._state==="fallback"&&(this._fallbackInFlight||Date.now()<this._retryAfterMs))return e&&this.refresh(),!1}return this._start(this._hass,r),!0}async refresh(){if(!this._hass||!this._lastParams||typeof this._hass.callWS!="function")return;let e=this._gen,r=++this._refreshSeq;try{let n=await this._hass.callWS({type:this._options.fallbackType,...this._lastParams});e===this._gen&&r===this._refreshSeq&&this._connected&&this._applyData(n)}catch(n){e===this._gen&&r===this._refreshSeq&&this._connected&&this._handleError(n)}}resetForConfig(e,r=!1,n){e&&(this._data=null,this._clockOffsetMs=0),this._lastWatchKey="",this._error=null,this._retryAfterMs=0;let i=n?.resync??!0;this._hass&&i&&this.sync(r),this._host.requestUpdate()}invalidateWatchKey(){this._lastWatchKey=""}async _start(e,r){this._teardown();let n=this._gen;this._connection=e.connection??null,this._attachReadyListener(this._connection);let i=null,o=e.connection?.subscribeMessage;if(typeof o=="function"){this._state="subscribing";try{let a=await o.call(e.connection,u=>{n!==this._gen||!this._connected||this._applyData(u)},{type:this._options.subscribeType,...r});if(n!==this._gen||!this._connected){this._safeUnsub(a);return}this._unsub=a,this._state="subscribed",this._retryAfterMs=0;return}catch(a){if(n!==this._gen||!this._connected)return;i=a}}if(this._state="fallback",typeof e.callWS!="function"){this._retryAfterMs=Date.now()+this._cooldownMs(),i!==null&&this._handleError(i);return}this._fallbackInFlight=!0;let s=++this._fallbackSeq,l=++this._refreshSeq;try{let a=await e.callWS({type:this._options.fallbackType,...r});n===this._gen&&l===this._refreshSeq&&this._connected&&this._applyData(a)}catch(a){n===this._gen&&l===this._refreshSeq&&this._connected&&this._handleError(a)}finally{n===this._gen&&s===this._fallbackSeq&&(this._fallbackInFlight=!1)}}};var L={en:{retry:"Retry",cancel:"Cancel",close:"Close",loading:"Loading\u2026",unavailable:"Unavailable",unknown:"Unknown",open_details:"Open details",no_units:"No Meltem units configured.",unit_not_found:"Meltem unit not found.",m3h_unit:"m\xB3/h",supply:"Supply",extract:"Extract",balanced:"Balanced",pending:"Sending\u2026",confirmed:"Confirmed",mismatch:"Readback mismatch",unconfirmed:"Unconfirmed",unverifiable:"Not verifiable during intensive",failed:"Command failed",airflow:"Airflow",outdoor_air:"Outdoor",exhaust:"Exhaust",room:"Room",humidity:"Humidity",co2:"CO\u2082",voc:"VOC",hrv:"HRV",mode_manual:"Manual",mode_off:"Off",mode_automatic:"Auto",mode_unbalanced:"Unbalanced",intensive:"Intensive",preset_low:"Low",preset_medium:"Medium",preset_high:"High",quick_mode:"Quick mode",sensor_control:"Sensor control",active:"Active",optional:"Optional",waiting:"Waiting",gateway_offline:"Gateway offline",outdoor_temp_chip:"Outdoor {temp}",open_room:"Open room view: {unit}",rooms_count:"{count} rooms",rooms_count_one:"1 room",dehumidify_possible:"Drying possible",dehumidify_tooltip_yes:"Supply air ({supply} g/m\xB3) is drier than room air ({extract} g/m\xB3).",dehumidify_tooltip_no:"Supply air ({supply} g/m\xB3) carries at least as much moisture as room air ({extract} g/m\xB3).",hrv_spread_small:"Indoor\u2013outdoor temperature spread is below 2 \xB0C for a reliable efficiency ratio.",filter_days:"Filter: {days} d",balance_delta:"Balance {delta}",heat_recovery:"Heat recovery",heat_loss:"Heat loss",temp_gain:"Temp. gain (\u0394T)",temp_cooling:"Cooling (\u0394T)",error_partial_write:"{unit} failed ({reason}). Already updated: {updated_units}.",cross_vent_active:"Cross-ventilation active",cross_vent_flow:"{supply_units} ({supply_flow} m\xB3/h) \u2192 {extract_units} ({extract_flow} m\xB3/h)",cross_vent_return_sensor:"Sensor auto",toast_sensor_sent:"Sensor control sent to all units",toast_sensor_sent_partial:"Sensor control sent to {count}/{total} units",toast_sensor_already_active:"Sensor control is already active",toast_sensor_mixed:"Sensor control sent to {sensor_count} unit(s); balanced ({value} m\xB3/h) sent to {plain_count} plain unit(s)",field_external_input_level:"Trigger level",field_external_input_on_delay:"On delay",field_external_input_run_on:"Run-on time"},de:{retry:"Erneut versuchen",cancel:"Abbrechen",close:"Schlie\xDFen",loading:"Wird geladen\u2026",unavailable:"Nicht verf\xFCgbar",unknown:"Unbekannt",open_details:"Details \xF6ffnen",no_units:"Keine Meltem-Ger\xE4te eingerichtet.",unit_not_found:"Meltem-Ger\xE4t nicht gefunden.",m3h_unit:"m\xB3/h",supply:"Zuluft",extract:"Abluft",balanced:"Ausgeglichen",pending:"Wird gesendet\u2026",confirmed:"Best\xE4tigt",mismatch:"Abweichende R\xFCckmeldung",unconfirmed:"Unbest\xE4tigt",unverifiable:"Bei Intensiv nicht pr\xFCfbar",failed:"Befehl fehlgeschlagen",airflow:"Luftstrom",outdoor_air:"Au\xDFenluft",exhaust:"Fortluft",room:"Raum",humidity:"Feuchte",co2:"CO\u2082",voc:"VOC",hrv:"WRG",mode_manual:"Manuell",mode_off:"Aus",mode_automatic:"Auto",mode_unbalanced:"Unbalanciert",intensive:"Intensiv",preset_low:"Niedrig",preset_medium:"Mittel",preset_high:"Hoch",quick_mode:"Schnellmodus",sensor_control:"Sensorregelung",active:"Aktiv",optional:"Optional",waiting:"Wartet",gateway_offline:"Gateway getrennt",outdoor_temp_chip:"Au\xDFen {temp}",open_room:"Raumansicht \xF6ffnen: {unit}",rooms_count:"{count} R\xE4ume",rooms_count_one:"1 Raum",dehumidify_possible:"Entfeuchtung m\xF6glich",dehumidify_tooltip_yes:"Zuluft ({supply}\xA0g/m\xB3) ist trockener als Raumluft ({extract}\xA0g/m\xB3).",dehumidify_tooltip_no:"Zuluft ({supply}\xA0g/m\xB3) enth\xE4lt mindestens so viel Feuchte wie Raumluft ({extract}\xA0g/m\xB3).",hrv_spread_small:"Temperaturdifferenz zwischen innen und au\xDFen unter 2\xA0\xB0C f\xFCr eine stabile Berechnung.",filter_days:"Filter: {days}\xA0T.",balance_delta:"Bilanz {delta}",heat_recovery:"W\xE4rmer\xFCckgewinnung",heat_loss:"W\xE4rmeverlust",temp_gain:"Temp.-Gewinn (\u0394T)",temp_cooling:"K\xFChlung (\u0394T)",error_partial_write:"{unit} fehlgeschlagen ({reason}). Bereits aktualisiert: {updated_units}.",cross_vent_active:"Querl\xFCftung aktiv",cross_vent_flow:"{supply_units} ({supply_flow}\xA0m\xB3/h) \u2192 {extract_units} ({extract_flow}\xA0m\xB3/h)",cross_vent_return_sensor:"Sensor-Automatik",toast_sensor_sent:"Sensorregelung an alle Ger\xE4te gesendet",toast_sensor_sent_partial:"Sensorregelung an {count}/{total} Ger\xE4te gesendet",toast_sensor_already_active:"Sensorregelung ist bereits aktiv",toast_sensor_mixed:"Sensorregelung an {sensor_count} Ger\xE4t(e), ausgeglichen ({value}\xA0m\xB3/h) an {plain_count} Basisger\xE4t(e) gesendet",field_external_input_level:"Schaltstufe",field_external_input_on_delay:"Einschaltverz\xF6gerung",field_external_input_run_on:"Nachlaufzeit"}};var Wt=35,Kt="meltem-climate-chart-select-unit",je=new Set(["humidity_control","co2_control","automatic"]);function qe(t){return typeof t=="string"&&je.has(t)}function Bt(t){return t==="failed"||t==="mismatch"||t==="unconfirmed"}function jt(t){if(typeof t=="string")return t.trim()||void 0;if(typeof t=="number"&&Number.isFinite(t))return String(t)}function qt(t){return t===null?"neutral":t>1200?"error":t>=800?"warn":"ok"}function Vt(t,e,r,n){switch(t){case"confirmed":return n?.showConfirmed?{status:"confirmed",label:r.confirmed,tone:"ok",icon:"mdi:check-circle-outline",detail:null}:null;case"pending":return{status:"pending",label:r.pending,tone:"info",icon:"mdi:progress-clock",detail:null};case"mismatch":return{status:"mismatch",label:r.mismatch,tone:"warn",icon:"mdi:alert-outline",detail:e};case"unconfirmed":return{status:"unconfirmed",label:r.unconfirmed,tone:"warn",icon:"mdi:clock-alert-outline",detail:e};case"unverifiable":return{status:"unverifiable",label:r.unverifiable,tone:"info",icon:"mdi:information-outline",detail:e};case"failed":return{status:"failed",label:r.failed,tone:"error",icon:"mdi:alert-circle-outline",detail:e};default:return n?.levelSource==="pending"?{status:"pending",label:r.pending,tone:"info",icon:"mdi:progress-clock",detail:null}:null}}function Ft(t,e,r,n,i){let o=e!==null?V(e,1,n):"\u2014",s=r!==null?V(r,1,n):"\u2014";return(i??Ce(L,n,t===!0?"dehumidify_tooltip_yes":"dehumidify_tooltip_no")).replaceAll("{supply}",o).replaceAll("{extract}",s)}function Yt(t,e){if(!t)return"";let r=new Set;for(let n of e)n&&r.add(n);return Array.from(r).sort().map(n=>`${n}:${t[n]?.state??""}:${t[n]?.last_updated??""}`).join("|")}function Gt(t){return!!(t.operation_mode_entity_id&&t.default_sensor_mode)}function Jt(t,e){let r=[],n=[],i=Number.isFinite(e)&&e>0?Math.round(e):1;for(let o of t){if(!o.available)continue;if(o.operation_mode_entity_id&&o.default_sensor_mode){qe(o.operation_mode)||r.push({entityId:o.operation_mode_entity_id,unitName:o.name,option:o.default_sensor_mode});continue}if(!o.device_id)continue;if(!(o.supply_air_flow!==null&&o.extract_air_flow!==null&&o.supply_air_flow===o.extract_air_flow)){let l=Number.isFinite(o.max_airflow)&&o.max_airflow>0?Math.round(o.max_airflow):100;n.push({deviceId:o.device_id,unitName:o.name,airflow:Math.min(l,i)})}}return{sensorTargets:r,plainBalancedTargets:n}}async function Zt(t,e,r){let n=[];for(let i of t){if(!r())return{ok:!1,updated:n,aborted:!0};try{await i.run(),n.push(i.unitName)}catch(o){if(!r())return{ok:!1,updated:n,aborted:!0};let s=q(o,void 0,e),l=n.length>0?Ce(L,e,"error_partial_write",{unit:i.unitName,reason:s,updated_units:n.join(", ")}):s;return{ok:!1,updated:n,aborted:!1,failedUnit:i.unitName,errorMessage:l}}}return{ok:!0,updated:n,aborted:!r()}}function Qt(t,e,r){return ie(t,e,r)}function ke(t){return P(t)?"de":"en"}function Ce(t,e,r,n){let i=t[ke(e)][r];if(n)for(let[o,s]of Object.entries(n))i=i.replaceAll(`{${o}}`,String(s));return i}function Ae(t,e){return t[ke(e)]}function Ee(t,e){e&&t.dispatchEvent(new CustomEvent("hass-more-info",{detail:{entityId:e},bubbles:!0,composed:!0}))}function Te(t,e){let r=e.trim();if(!r)return t||"/";if(r.startsWith("/"))return`/${r.replace(/^\/+/,"")}`;let i=(t||"").replace(/\/+$/,"").split("/").filter(Boolean);return i.length>=2?`/${i.slice(0,-1).join("/")}/${r}`:i.length===1?`/${i[0]}/${r}`:`/${r}`}function Ve(t){if(!t||typeof window>"u")return;let e=Te(window.location?.pathname??"",t);window.history&&typeof window.history.pushState=="function"&&window.history.pushState(null,"",e),window.dispatchEvent(new CustomEvent("location-changed",{detail:{replace:!1}}))}function Xt(t,e){return t?e===!0||t.startsWith("/"):!1}function er(t){let e=typeof window<"u"?window.location?.pathname??"":"";return Te(e,t)}function tr(t,e){e&&(t.metaKey||t.ctrlKey||t.shiftKey||t.altKey||t.button!==0||(t.preventDefault(),Ve(e)))}function rr(t,e){let r=typeof e=="string"?[e]:e;t.updateComplete.then(()=>{if(t.isConnected)for(let n of r){let o=Array.from(t.shadowRoot?.querySelectorAll(n)??[]).find(s=>!s.disabled);if(o){o.focus();return}}})}async function nr(t,e,r,n={},i){if(typeof t.callService=="function"){i?await t.callService(e,r,n,i):await t.callService(e,r,n);return}if(typeof t.callWS=="function"){let o={type:"call_service",domain:e,service:r,service_data:n};i&&(o.target=i),await t.callWS(o);return}throw new Error(`Unable to call Home Assistant service ${e}.${r}`)}function Fe(t){return!t||t==="neutral"?"":` is-${t}`}function ne(t,e,r){return p`
    <div class="mv-error-box" role="alert">
      <span class="mv-error-msg">
        <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
        <span>${t}</span>
      </span>
      <button type="button" class="mv-retry-btn" @click=${r}>
        <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
        <span>${e}</span>
      </button>
    </div>
  `}function lr(t,e,r,n="alert"){return p`
    <div class="mv-error-box" role=${n||c}>
      <span class="mv-error-msg">
        <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
        <span>${t}</span>
      </span>
      <button type="button" class="mv-retry-btn" @click=${r}>${e}</button>
    </div>
  `}function cr(t,e,r){return t?ne(t,e,r):c}function Ye(t,e="mdi:information-outline"){return p`
    <div class="mv-empty-state">
      <ha-icon icon=${e} aria-hidden="true"></ha-icon>
      <span>${t}</span>
    </div>
  `}function Ge(t,e){return p`
    <div class="mv-skeleton" aria-busy="true" aria-label=${e||c}>
      ${t.map((r,n)=>p`<div
            class="mv-skel-box"
            style=${n===0&&t.length>1?`height:${r}px;width:45%`:`height:${r}px`}
          ></div>`)}
    </div>
  `}function dr(t){let e=Ae(L,t.lang);return t.errorFirst&&t.error&&!t.hasData?p`
      <ha-card class="is-chrome-state">
        ${ne(t.error,e.retry,t.onRetry)}
      </ha-card>
    `:t.loading&&!t.hasData?p`
      <ha-card class="is-chrome-state">
        ${Ge(t.skeletonHeights,e.loading)}
      </ha-card>
    `:t.error&&!t.hasData?p`
      <ha-card class="is-chrome-state">
        ${ne(t.error,e.retry,t.onRetry)}
      </ha-card>
    `:!t.hasData||t.emptyMessage?p`
      <ha-card class="is-chrome-state">
        ${Ye(t.emptyMessage??e.no_units,t.emptyIcon)}
      </ha-card>
    `:null}function pr(t){let e=t.headerClass?`mv-card-header ${t.headerClass}`:"mv-card-header",r=t.titleClass?`mv-card-title ${t.titleClass}`:"mv-card-title",n=p`
    <ha-icon icon=${t.icon} aria-hidden="true"></ha-icon>
    <span>${t.title}</span>
    ${t.titleSuffix??c}
  `;return p`
    <div class=${e}>
      ${t.heading?p`<h2 class=${r}>${n}</h2>`:p`<div class=${r}>${n}</div>`}
      ${t.trailing??c}
    </div>
  `}function Je(t){return t==="error"?"mdi:alert-circle-outline":t==="warning"?"mdi:alert-outline":"mdi:information-outline"}function ur(t){let e=t.icon??Je(t.severity),r=t.extraClass?`mv-alert-row sev-${t.severity} ${t.extraClass}`:`mv-alert-row sev-${t.severity}`,n=t.titleClass??"mv-alert-row-title",i=p`
    <span class=${n}>${t.title}</span>
    ${t.detail?p`<span class="mv-alert-row-detail">${t.detail}</span>`:c}
  `;return t.onClick?p`
      <button type="button" class=${r} @click=${t.onClick}>
        <ha-icon class="mv-alert-row-icon" icon=${e} aria-hidden="true"></ha-icon>
        <span class="mv-alert-row-text">${i}</span>
        ${t.action??c}
      </button>
    `:p`
    <div class=${r} role=${t.role||c}>
      <ha-icon class="mv-alert-row-icon" icon=${e} aria-hidden="true"></ha-icon>
      <div class="mv-alert-row-text">${i}</div>
      ${t.action??c}
    </div>
  `}function hr(t,e){let r=["mv-chip"];e.compact&&r.push("is-compact"),e.muted&&r.push("is-muted");let n=Fe(e.tone).trim();n&&r.push(n),e.extraClass&&r.push(e.extraClass);let i=r.join(" "),o=p`
    ${e.icon?p`<ha-icon icon=${e.icon} aria-hidden="true"></ha-icon>`:c}
    ${typeof e.label=="string"?p`<span>${e.label}</span>`:e.label}
    ${e.trailing??c}
  `,s=e.entityId?.trim()||"";if(s||e.onClick){let l=e.onClick??(()=>Ee(t,s));return p`
      <button
        type="button"
        class=${i}
        title=${e.title||c}
        aria-label=${e.ariaLabel||c}
        @click=${l}
      >
        ${o}
      </button>
    `}return p`
    <span class=${i} title=${e.title||c} aria-label=${e.ariaLabel||c}>
      ${o}
    </span>
  `}export{m as a,p as b,Ze as c,w as d,c as e,Xe as f,C as g,We as h,bt as i,_t as j,yt as k,xt as l,wt as m,$t as n,St as o,kt as p,Ct as q,At as r,Et as s,Tt as t,Rt as u,q as v,Se as w,L as x,Wt as y,Kt as z,qe as A,Bt as B,jt as C,qt as D,Vt as E,Ft as F,Yt as G,Gt as H,Jt as I,Zt as J,Qt as K,Ce as L,Ae as M,Ee as N,Te as O,Ve as P,Xt as Q,er as R,tr as S,rr as T,nr as U,Fe as V,ne as W,lr as X,cr as Y,Ye as Z,Ge as _,dr as $,pr as aa,ur as ba,hr as ca};
