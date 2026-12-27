// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
var e=[2.8,2.3,1.8,1.3,.8],c=100;function o(n,t){if(typeof n!="number"||!Number.isFinite(n)||n<=0)return null;let u=Number.isFinite(t)&&t>0?t:c,i=Math.min(1,n/u),r=Math.round(i*(e.length-1));return e[r]}export{o as a};
