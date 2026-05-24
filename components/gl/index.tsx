import { Effects } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Particles } from "./particles";
import { VignetteShader } from "./shaders/vignetteShader";

const particleConfig = {
  speed: 1.0,
  noiseScale: 0.6,
  noiseIntensity: 0.52,
  timeScale: 1,
  focus: 3.8,
  aperture: 1.79,
  pointSize: 10.0,
  opacity: 0.8,
  planeScale: 10.0,
  size: 512,
  vignetteDarkness: 1.5,
  vignetteOffset: 0.4,
  useManualTime: false,
  manualTime: 0,
};

export const GL = ({ hovering, theme = "dark" }: { hovering: boolean; theme?: "dark" | "light" }) => {
  return (
    <div id="webgl">
      <Canvas
        camera={{
          position: [
            1.2629783123314589, 2.664606471394044, -1.8178993743288914,
          ],
          fov: 50,
          near: 0.01,
          far: 300,
        }}
      >
        <color attach="background" args={[theme === "light" ? "#f6f3ec" : "#000"]} />
        <Particles
          speed={particleConfig.speed}
          aperture={particleConfig.aperture}
          focus={particleConfig.focus}
          size={particleConfig.size}
          noiseScale={particleConfig.noiseScale}
          noiseIntensity={particleConfig.noiseIntensity}
          timeScale={particleConfig.timeScale}
          pointSize={particleConfig.pointSize}
          opacity={particleConfig.opacity}
          planeScale={particleConfig.planeScale}
          useManualTime={particleConfig.useManualTime}
          manualTime={particleConfig.manualTime}
          introspect={hovering}
          color={theme === "light" ? "#050505" : "#ffffff"}
        />
        <Effects multisamping={0} disableGamma>
          <shaderPass
            args={[VignetteShader]}
            uniforms-darkness-value={particleConfig.vignetteDarkness}
            uniforms-offset-value={particleConfig.vignetteOffset}
          />
        </Effects>
      </Canvas>
    </div>
  );
};
