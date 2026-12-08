"use strict";

(() => {
    const carousel = document.querySelector("#appetite-carousel");
    const stage = document.querySelector("#appetite-stage");
    const foods = [...stage.querySelectorAll(".appetite-food")];
    // Product names, prices, sizes and customizations remain owned by MENU.
    const items = foods.map(button => getItem(button.dataset.menuId));
    const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
    const direction = lang === "ar" ? -1 : 1;
    const count = items.length;
    const angleStep = 360 / count;
    const animationDuration = 720;
    const swipeThreshold = 42;
    const dragStartDistance = 6;
    // How far the dishes swing left and right, in % of the stage width.
    const orbitRadius = 38.1;
    const autoAdvanceDelay = 8000;
    const hoverCapable = matchMedia("(hover: hover)");
    const liveRegion = carousel.querySelector(".appetite-product");
    let activeIndex = 2;
    let rotation = -activeIndex * angleStep;
    let targetRotation = rotation;
    let animationFrame;
    let gesture = null;
    let suppressClickUntil = 0;
    let autoAdvanceTimer;

    function renderOrbit() {
        foods.forEach((button, index) => {
            const angle = (index * angleStep + rotation) * Math.PI / 180;
            const depth = Math.cos(angle);
            button.style.setProperty("--orbit-x", `${50 + direction * Math.sin(angle) * orbitRadius}%`);
            button.style.setProperty("--orbit-y", `${43 + depth * 12}%`);
            button.style.setProperty("--depth", depth);
            button.style.setProperty("--angle", `${direction * Math.sin(angle) * 15 - depth * 5}deg`);
            button.style.setProperty("--layer", Math.round((depth + 1) * 100));
            button.style.setProperty("--brightness", .833 + depth * .167);
        });
    }

    function animateOrbit() {
        cancelAnimationFrame(animationFrame);
        if (motionPreference.matches) {
            rotation = targetRotation;
            renderOrbit();
            return;
        }
        const start = rotation;
        const startTime = performance.now();
        function frame(now) {
            const progress = Math.min((now - startTime) / animationDuration, 1);
            rotation = start + (targetRotation - start) * (1 - (1 - progress) ** 3);
            renderOrbit();
            if (progress < 1) animationFrame = requestAnimationFrame(frame);
        }
        animationFrame = requestAnimationFrame(frame);
    }

    function selectProduct(index) {
        const nextIndex = (index + count) % count;
        let step = nextIndex - activeIndex;
        if (step > 1) step -= count;
        if (step < -1) step += count;
        targetRotation -= step * angleStep;
        activeIndex = nextIndex;
        const item = items[activeIndex];
        foods.forEach((button, itemIndex) => {
            const position = (itemIndex - activeIndex + count) % count;
            button.dataset.slot = ["center", "right", "left"][position];
            const action = position === 0 ? (lang === "ar" ? "اختار" : "Customize") : (lang === "ar" ? "اعرض" : "Show");
            button.setAttribute("aria-label", `${action} ${items[itemIndex].name[lang]}`);
            button.setAttribute("aria-pressed", String(position === 0));
        });
        document.querySelector("#appetite-product-name").textContent = item.name[lang];
        const from = item.sizeOptions ? (lang === "ar" ? "من " : "From ") : "";
        document.querySelector("#appetite-product-price").textContent = `${from}${item.price} ${lang === "ar" ? "ج.م" : "EGP"}`;
        document.querySelector("#appetite-position").textContent = String(activeIndex + 1).padStart(2, "0");
        document.querySelector("#appetite-order").setAttribute("aria-label", `${lang === "ar" ? "اختار" : "Customize"} ${item.name[lang]}`);
        animateOrbit();
    }

    function customizeActiveProduct() {
        openCustomize(items[activeIndex].id);
    }

    // The centre dish stays exactly under the finger for the first 60 degrees. Past that an exact match is
    // impossible (the orbit curves away), so the turn carries on at the same speed until the next dish is centred.
    function dragAngle(reach) {
        const followLimit = Math.sin(Math.PI / 3);
        const size = Math.abs(reach);
        const turn = size <= followLimit ? Math.asin(size) : Math.PI / 3 + (size - followLimit) * 2;
        return Math.sign(reach) * Math.min(turn * 180 / Math.PI, angleStep);
    }

    function endGesture() {
        const wasDragging = gesture.dragging;
        gesture = null;
        stage.classList.remove("is-dragging");
        return wasDragging;
    }

    function cancelGesture() {
        suppressClickUntil = performance.now() + 500;
        if (gesture && endGesture()) animateOrbit();
    }

    function autoAdvance() {
        if (gesture || document.hidden || motionPreference.matches) return;
        if (document.querySelector("#modal-overlay.open, #drawer.open")) return;
        // :hover sticks after a tap on touch screens, so only trust it where a real hover exists.
        if (hoverCapable.matches && carousel.matches(":hover")) return;
        if (carousel.matches(":focus-visible") || carousel.querySelector(":focus-visible")) return;
        // Screen readers must not hear a new dish every few seconds.
        liveRegion.setAttribute("aria-live", "off");
        selectProduct(activeIndex + 1);
    }

    function restartAutoAdvance() {
        liveRegion.setAttribute("aria-live", "polite");
        clearInterval(autoAdvanceTimer);
        autoAdvanceTimer = setInterval(autoAdvance, autoAdvanceDelay);
    }

    foods.forEach((button, index) => button.addEventListener("click", () => {
        if (activeIndex === index) customizeActiveProduct();
        else selectProduct(index);
    }));
    document.querySelector("#appetite-order").addEventListener("click", customizeActiveProduct);
    document.querySelector("#appetite-previous").addEventListener("click", () => selectProduct(activeIndex - 1));
    document.querySelector("#appetite-next").addEventListener("click", () => selectProduct(activeIndex + 1));
    carousel.setAttribute("aria-label", lang === "ar" ? "اختار مزاجك، تلات أصناف" : "Choose your craving, three dishes");
    document.querySelector("#appetite-previous").setAttribute("aria-label", lang === "ar" ? "الصنف اللي قبله" : "Previous dish");
    document.querySelector("#appetite-next").setAttribute("aria-label", lang === "ar" ? "الصنف اللي بعده" : "Next dish");

    carousel.addEventListener("keydown", event => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        selectProduct(activeIndex + direction * (event.key === "ArrowLeft" ? -1 : 1));
    });
    stage.addEventListener("pointerdown", event => {
        if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
        gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false, base: 0, originX: 0 };
    });
    window.addEventListener("pointermove", event => {
        if (!gesture || event.pointerId !== gesture.id) return;
        // A mouse released outside the window never sends pointerup.
        if (event.pointerType === "mouse" && event.buttons === 0) { cancelGesture(); return; }
        const deltaX = event.clientX - gesture.x;
        if (!gesture.dragging) {
            if (Math.abs(deltaX) < dragStartDistance || Math.abs(deltaX) < Math.abs(event.clientY - gesture.y) * 1.25) return;
            cancelAnimationFrame(animationFrame);
            gesture.dragging = true;
            gesture.base = rotation;
            // Measure the drag from here, so the dish does not jump when the drag starts.
            gesture.originX = event.clientX;
            stage.classList.add("is-dragging");
        }
        const reach = (event.clientX - gesture.originX) / (stage.clientWidth * orbitRadius / 100);
        rotation = gesture.base + direction * dragAngle(reach);
        renderOrbit();
    });
    window.addEventListener("pointerup", event => {
        if (!gesture || event.pointerId !== gesture.id) return;
        const deltaX = event.clientX - gesture.x;
        const deltaY = event.clientY - gesture.y;
        const wasDragging = endGesture();
        if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) > 10) suppressClickUntil = performance.now() + 500;
        if (Math.abs(deltaX) < swipeThreshold || Math.abs(deltaX) < Math.abs(deltaY) * 1.25) {
            if (wasDragging) animateOrbit();
            return;
        }
        selectProduct(activeIndex + direction * (deltaX < 0 ? 1 : -1));
    });
    // Fires when a phone turns the touch into a page scroll: put the dish back.
    window.addEventListener("pointercancel", cancelGesture);
    ["pointerdown", "keydown", "pointerleave"].forEach(type => carousel.addEventListener(type, restartAutoAdvance));
    stage.addEventListener("click", event => {
        // A completed swipe must never also activate the food button underneath it.
        if (event.detail === 0 || performance.now() >= suppressClickUntil) return;
        event.preventDefault();
        event.stopImmediatePropagation();
    }, true);
    motionPreference.addEventListener("change", animateOrbit);
    renderOrbit();
    selectProduct(activeIndex);
    restartAutoAdvance();
})();
