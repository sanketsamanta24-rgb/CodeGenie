import { useEffect, useRef } from "react";
import "./animations.css";

/**
 * ThreeBackground
 * ---------------------------------------------------------------
 * A fixed, non-interactive Three.js scene (https://threejs.org/)
 * rendered behind the landing page:
 *   - a drifting "code network" of glowing nodes joined by lines
 *   - a slowly rotating wireframe icosahedron + inner core
 *   - mouse + scroll parallax
 *
 * It is purely additive: it never touches existing components, only
 * paints into its own <canvas>. It is theme aware (light / dark),
 * pauses when the tab is hidden or the user is not on the home page,
 * and is disabled for users who prefer reduced motion.
 */

const THEMES = {
  light: { primary: 0x0969da, accent: 0x8250df, nodeOpacity: 0.55, lineOpacity: 0.22, shapeOpacity: 0.28 },
  dark: { primary: 0x58a6ff, accent: 0xbc8cff, nodeOpacity: 0.85, lineOpacity: 0.28, shapeOpacity: 0.4 },
};

export default function ThreeBackground() {
  const mountRef = useRef(null);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const mount = mountRef.current;
    if (!mount) return;

    let cancelled = false;
    let cleanup = () => {};

    import("three").then((THREE) => {
      if (cancelled) return;

      let renderer;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
      } catch {
        return; // WebGL unavailable: silently skip the effect
      }

      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.setClearColor(0x000000, 0);
      mount.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
      camera.position.z = 14;

      const world = new THREE.Group();
      scene.add(world);

      // ---- Node network ------------------------------------------------
      const NODE_COUNT = window.innerWidth < 700 ? 55 : 110;
      const LINK_DIST = 4.2;
      const BOUNDS = { x: 17, y: 11, z: 7 };

      const positions = new Float32Array(NODE_COUNT * 3);
      const velocities = new Float32Array(NODE_COUNT * 3);
      for (let i = 0; i < NODE_COUNT; i++) {
        positions[i * 3] = (Math.random() - 0.5) * BOUNDS.x * 2;
        positions[i * 3 + 1] = (Math.random() - 0.5) * BOUNDS.y * 2;
        positions[i * 3 + 2] = (Math.random() - 0.5) * BOUNDS.z * 2;
        velocities[i * 3] = (Math.random() - 0.5) * 0.012;
        velocities[i * 3 + 1] = (Math.random() - 0.5) * 0.012;
        velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.006;
      }

      const nodeGeo = new THREE.BufferGeometry();
      nodeGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      const nodeMat = new THREE.PointsMaterial({
        size: 0.14,
        transparent: true,
        depthWrite: false,
        sizeAttenuation: true,
      });
      const nodes = new THREE.Points(nodeGeo, nodeMat);
      world.add(nodes);

      const maxSegments = NODE_COUNT * 6;
      const linePositions = new Float32Array(maxSegments * 6);
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute("position", new THREE.BufferAttribute(linePositions, 3));
      lineGeo.setDrawRange(0, 0);
      const lineMat = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false });
      const lines = new THREE.LineSegments(lineGeo, lineMat);
      world.add(lines);

      // ---- Hero wireframe shape ---------------------------------------
      const shape = new THREE.Group();
      shape.position.set(7.5, 0.4, -3);
      const outerGeo = new THREE.IcosahedronGeometry(3.2, 1);
      const outerMat = new THREE.MeshBasicMaterial({ wireframe: true, transparent: true, depthWrite: false });
      const outer = new THREE.Mesh(outerGeo, outerMat);
      const innerGeo = new THREE.OctahedronGeometry(1.5, 0);
      const innerMat = new THREE.MeshBasicMaterial({ wireframe: true, transparent: true, depthWrite: false });
      const inner = new THREE.Mesh(innerGeo, innerMat);
      shape.add(outer, inner);
      world.add(shape);

      // ---- Theme -------------------------------------------------------
      let currentTheme = "";
      const applyTheme = (name) => {
        if (name === currentTheme) return;
        currentTheme = name;
        const t = THEMES[name];
        nodeMat.color.setHex(t.primary);
        nodeMat.opacity = t.nodeOpacity;
        lineMat.color.setHex(t.primary);
        lineMat.opacity = t.lineOpacity;
        outerMat.color.setHex(t.primary);
        outerMat.opacity = t.shapeOpacity;
        innerMat.color.setHex(t.accent);
        innerMat.opacity = t.shapeOpacity + 0.1;
      };

      // ---- Sizing ------------------------------------------------------
      const resize = () => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        renderer.setSize(w, h, false);
        renderer.domElement.style.width = "100%";
        renderer.domElement.style.height = "100%";
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        shape.visible = w > 900; // keep small screens clean
      };
      resize();
      window.addEventListener("resize", resize);

      // ---- Input -------------------------------------------------------
      const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
      const onMove = (e) => {
        mouse.tx = (e.clientX / window.innerWidth - 0.5) * 2;
        mouse.ty = (e.clientY / window.innerHeight - 0.5) * 2;
      };
      window.addEventListener("pointermove", onMove, { passive: true });

      // ---- Loop --------------------------------------------------------
      let raf = 0;
      let lastCheck = 0;
      let active = false;
      let visible = !document.hidden;
      const onVisibility = () => { visible = !document.hidden; };
      document.addEventListener("visibilitychange", onVisibility);

      const updateLinks = () => {
        let seg = 0;
        const d2max = LINK_DIST * LINK_DIST;
        for (let i = 0; i < NODE_COUNT && seg < maxSegments; i++) {
          const ix = positions[i * 3], iy = positions[i * 3 + 1], iz = positions[i * 3 + 2];
          for (let j = i + 1; j < NODE_COUNT && seg < maxSegments; j++) {
            const dx = ix - positions[j * 3];
            const dy = iy - positions[j * 3 + 1];
            const dz = iz - positions[j * 3 + 2];
            if (dx * dx + dy * dy + dz * dz < d2max) {
              const o = seg * 6;
              linePositions[o] = ix; linePositions[o + 1] = iy; linePositions[o + 2] = iz;
              linePositions[o + 3] = positions[j * 3];
              linePositions[o + 4] = positions[j * 3 + 1];
              linePositions[o + 5] = positions[j * 3 + 2];
              seg++;
            }
          }
        }
        lineGeo.setDrawRange(0, seg * 2);
        lineGeo.attributes.position.needsUpdate = true;
      };

      const tick = (now) => {
        raf = requestAnimationFrame(tick);

        // Re-evaluate page + theme a few times a second
        if (now - lastCheck > 300) {
          lastCheck = now;
          const app = document.querySelector(".app");
          const onHome = Boolean(document.querySelector(".hero"));
          if (onHome !== active) {
            active = onHome;
            mount.classList.toggle("cg-three-visible", active);
            document.documentElement.classList.toggle("cg-three-on", active);
          }
          if (app) applyTheme(app.classList.contains("theme-dark") ? "dark" : "light");
        }
        if (!active || !visible) return;

        const t = now * 0.001;

        for (let i = 0; i < NODE_COUNT; i++) {
          const k = i * 3;
          positions[k] += velocities[k];
          positions[k + 1] += velocities[k + 1];
          positions[k + 2] += velocities[k + 2];
          if (Math.abs(positions[k]) > BOUNDS.x) velocities[k] *= -1;
          if (Math.abs(positions[k + 1]) > BOUNDS.y) velocities[k + 1] *= -1;
          if (Math.abs(positions[k + 2]) > BOUNDS.z) velocities[k + 2] *= -1;
        }
        nodeGeo.attributes.position.needsUpdate = true;
        updateLinks();

        mouse.x += (mouse.tx - mouse.x) * 0.04;
        mouse.y += (mouse.ty - mouse.y) * 0.04;
        const scroll = window.scrollY || 0;

        world.rotation.y = mouse.x * 0.12 + t * 0.02;
        world.rotation.x = mouse.y * 0.08;
        camera.position.y = -scroll * 0.0035;
        camera.position.x = mouse.x * 0.6;

        outer.rotation.x = t * 0.18;
        outer.rotation.y = t * 0.24;
        inner.rotation.x = -t * 0.3;
        inner.rotation.z = t * 0.22;
        shape.position.y = 0.4 + Math.sin(t * 0.8) * 0.35;

        renderer.render(scene, camera);
      };
      raf = requestAnimationFrame(tick);

      cleanup = () => {
        cancelAnimationFrame(raf);
        window.removeEventListener("resize", resize);
        window.removeEventListener("pointermove", onMove);
        document.removeEventListener("visibilitychange", onVisibility);
        document.documentElement.classList.remove("cg-three-on");
        nodeGeo.dispose(); nodeMat.dispose();
        lineGeo.dispose(); lineMat.dispose();
        outerGeo.dispose(); outerMat.dispose();
        innerGeo.dispose(); innerMat.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    });

    return () => {
      cancelled = true;
      cleanup();
    };
  }, []);

  return <div ref={mountRef} className="cg-three-bg" aria-hidden="true" />;
}
