// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{b as l}from"./chunk-W6QFGIZO.js";function r(){return typeof HTMLDialogElement<"u"&&"closedBy"in HTMLDialogElement.prototype}function d(i,t){if(t.target!==i)return!1;let e=i.getBoundingClientRect();return e.width===0&&e.height===0?!0:!(e.top<=t.clientY&&t.clientY<=e.top+e.height&&e.left<=t.clientX&&t.clientX<=e.left+e.width)}function m(i,t,e={}){let o=e.canDismiss??(()=>!0);if(e.manageAttribute!==!1&&i.setAttribute("closedby",o()?"any":"none"),r())return()=>{};let n=a=>{o()&&d(i,a)&&t()};return i.addEventListener("click",n),()=>{i.removeEventListener("click",n)}}var g=l`
  dialog.mv-dialog {
    max-height: min(92dvh, 720px);
    overflow: hidden;
  }

  dialog.mv-dialog[open] {
    display: flex;
    flex-direction: column;
  }

  .mv-dialog-surface {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .mv-dialog-header {
    flex: 0 0 auto;
    min-width: 0;
  }

  .mv-dialog-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    min-width: 0;
  }

  .mv-dialog-body-text {
    margin: 0;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .mv-dialog-footer {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 8px;
    padding-block-start: 8px;
    border-block-start: 1px solid var(--mv-divider);
  }

  @media (max-height: 520px) {
    dialog.mv-dialog {
      max-height: min(92dvh, 720px);
    }

    .mv-dialog-surface {
      padding: 10px 14px;
      gap: 8px;
    }

    .mv-dialog-footer {
      padding-block-start: 6px;
    }
  }
`;export{m as a,g as b};
