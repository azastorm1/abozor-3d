// Сияние вокруг лампы. Это плоский кружок лицом к камере: если просто поставить его у фары, он врезается в бампер
// и обрывается рваной тенью. Поэтому глубину считаем так, будто кружок ближе к камере, а сзади лампы сияние гаснет.
// dir — куда светит лампа по оси x своей группы: 1 или −1; push — на сколько метров ближе.
export function flare(material, dir = 1, push = 0.7) {
  material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('void main() {', 'varying float vFacing;\nvoid main() {').replace('gl_Position = projectionMatrix * mvPosition;', `gl_Position = projectionMatrix * mvPosition;
	{
		vec3 mid = modelViewMatrix[ 3 ].xyz;
		float far = length( mid );
		vec4 near = projectionMatrix * vec4( mvPosition.xyz * ( 1.0 - min( ${push.toFixed(2)}, far * 0.5 ) / far ), 1.0 );
		gl_Position.z = near.z / near.w * gl_Position.w;
		vFacing = smoothstep( -0.12, 0.3, dot( normalize( modelViewMatrix[ 0 ].xyz ) * ${dir.toFixed(1)}, -mid / far ) );
	}`);
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'varying float vFacing;\nvoid main() {').replace('#include <opaque_fragment>', '#include <opaque_fragment>\n\tgl_FragColor.a *= vFacing;');
  };
  material.customProgramCacheKey = () => `flare${dir}/${push}`;
  return material;
}
