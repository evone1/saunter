const a=6378137, e2=.00669438002290, ep2=e2/(1-e2), k=.9999, lon0=121*Math.PI/180

export function projectTwd97([longitude,latitude]){
  const p=latitude*Math.PI/180, l=longitude*Math.PI/180
  const sin=Math.sin(p), cos=Math.cos(p), tan=Math.tan(p)
  const N=a/Math.sqrt(1-e2*sin*sin), T=tan*tan, C=ep2*cos*cos, D=cos*(l-lon0)
  const M=a*((1-e2/4-3*e2**2/64-5*e2**3/256)*p
    -(3*e2/8+3*e2**2/32+45*e2**3/1024)*Math.sin(2*p)
    +(15*e2**2/256+45*e2**3/1024)*Math.sin(4*p)-35*e2**3/3072*Math.sin(6*p))
  return [
    250000+k*N*(D+(1-T+C)*D**3/6+(5-18*T+T*T+72*C-58*ep2)*D**5/120),
    k*(M+N*tan*(D*D/2+(5-T+9*C+4*C*C)*D**4/24+(61-58*T+T*T+600*C-330*ep2)*D**6/720)),
  ]
}
