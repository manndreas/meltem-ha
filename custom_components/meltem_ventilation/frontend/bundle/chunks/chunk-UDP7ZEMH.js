// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
var e=[2.8,2.3,1.8,1.3,.8],c=100;function _(n,t){if(typeof n!="number"||!Number.isFinite(n)||n<=0)return null;let u=Number.isFinite(t)&&t>0?t:c,r=Math.min(1,n/u),i=Math.round(r*(e.length-1));return e[i]}export{_ as a};
