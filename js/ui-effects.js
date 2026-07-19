(function () {
    "use strict";

    const root = document.documentElement;
    let frame = null;

    function updateParallax(event) {
        if (frame) cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
            const offsetX = (event.clientX / Math.max(window.innerWidth, 1) - 0.5) * 12;
            const offsetY = (event.clientY / Math.max(window.innerHeight, 1) - 0.5) * 12;
            root.style.setProperty("--parallax-x", `${offsetX.toFixed(1)}px`);
            root.style.setProperty("--parallax-y", `${offsetY.toFixed(1)}px`);
        });
    }

    window.addEventListener("pointermove", updateParallax, { passive: true });
}());
