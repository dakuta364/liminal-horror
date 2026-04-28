// js/confetti.js
window.startConfetti = function () {
    const canvas = document.getElementById('confetti-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    let particles = [];
    const colors = ['#fce18a', '#ff726d', '#b48def', '#f4306d', '#00ffaa'];

    for (let i = 0; i < 150; i++) {
        const isLeft = i % 2 === 0;
        particles.push({
            x: isLeft ? 0 : window.innerWidth,
            y: window.innerHeight * 0.5 + (Math.random() - 0.5) * 200, // Shoot from middle sides
            vx: (isLeft ? 1 : -1) * (15 + Math.random() * 15),
            vy: -15 - Math.random() * 15, // Shoot upwards
            color: colors[Math.floor(Math.random() * colors.length)],
            size: Math.random() * 8 + 6,
            rot: Math.random() * 360,
            rotSpeed: (Math.random() - 0.5) * 10
        });
    }

    function render() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        particles.forEach(p => {
            p.x += p.vx;
            p.y += p.vy;
            p.vy += 0.4; // gravity
            p.rot += p.rotSpeed;

            // Optional air resistance
            if (p.x < window.innerWidth / 2 && p.vx > 0) p.vx -= 0.1;
            else if (p.x > window.innerWidth / 2 && p.vx < 0) p.vx += 0.1;

            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot * Math.PI / 180);
            ctx.fillStyle = p.color;
            ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
            ctx.restore();
        });

        // Loop animation until restarted
        if (window.Player && window.Player.hasWon) {
            requestAnimationFrame(render);
        }
    }
    render();
};
