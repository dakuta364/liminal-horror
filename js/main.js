// js/main.js
const Main = {
    scene: null,
    camera: null,
    renderer: null,
    composer: null,
    clock: null,
    ambientLight: null,
    playerLight: null,
    gameStarted: false,
    horrorBrightness: 1.0,
    targetHorrorBrightness: 1.0,
    monsterAggression: 0.0,
    targetMonsterAggression: 0.0,
    timeAccumulator: 0,

    init: function () {
        const container = document.getElementById('game-container');

        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(window.Config.FOG_COLOR);
        this.scene.fog = new THREE.Fog(window.Config.FOG_COLOR, 2, window.Config.RENDER_DISTANCE);

        this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
        this.camera.rotation.order = 'YXZ';

        this.renderer = new THREE.WebGLRenderer({ antialias: false });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(1);
        container.appendChild(this.renderer.domElement);

        this.ambientLight = new THREE.AmbientLight(window.Config.AMBIENT_LIGHT);
        this.scene.add(this.ambientLight);

        this.renderer.toneMapping = THREE.LinearToneMapping;
        this.renderer.toneMappingExposure = window.Config.START_BRIGHTNESS_MULTIPLIER || 1.0;

        this.playerLight = new THREE.PointLight(0xffffff, 0.8, 15);
        this.scene.add(this.playerLight);

        this.setupPostProcessing();
        this.clock = new THREE.Clock();

        window.addEventListener('resize', this.onWindowResize.bind(this), false);

        THREE.Cache.enabled = true;
        this._setupMenuEvents();
    },

    _setupMenuEvents: function () {
        const startScreen = document.getElementById('start-screen');
        const menuAudio = document.getElementById('menu-audio');
        const musicToggle = document.getElementById('menu-music-toggle');
        const iconOn = document.getElementById('music-icon-on');
        const iconOff = document.getElementById('music-icon-off');

        if (menuAudio) {
            menuAudio.volume = 0.35;
        }

        if (musicToggle) {
            musicToggle.addEventListener('click', (e) => {
                e.stopPropagation();
                this._playKeySound();

                if (menuAudio.paused) {
                    menuAudio.play().catch(() => { });
                    musicToggle.classList.add('active');
                    iconOn.classList.remove('hidden');
                    iconOff.classList.add('hidden');
                } else {
                    menuAudio.pause();
                    musicToggle.classList.remove('active');
                    iconOn.classList.add('hidden');
                    iconOff.classList.remove('hidden');
                }
            });
        }

        startScreen.addEventListener('click', (e) => {
            if (e.target.closest('#menu-music-toggle')) return;
            this._playKeySound();
            startScreen.classList.add('hidden');
            this.startGame();
        });
    },

    _keyAudioCtx: null,
    _playKeySound: function () {
        try {
            if (!this._keyAudioCtx) this._keyAudioCtx = new AudioContext();
            const ctx = this._keyAudioCtx;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.type = 'square';
            osc.frequency.setValueAtTime(880 + Math.random() * 200, ctx.currentTime);
            gain.gain.setValueAtTime(0.03, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
            osc.start(ctx.currentTime);
            osc.stop(ctx.currentTime + 0.08);
        } catch (e) { }
    },

    setupPostProcessing: function () {
        this.composer = new THREE.EffectComposer(this.renderer);
        const renderPass = new THREE.RenderPass(this.scene, this.camera);
        this.composer.addPass(renderPass);
        const filmPass = new THREE.FilmPass(0.35, 0.6, 648, false);
        this.composer.addPass(filmPass);

        const curvatureShader = {
            uniforms: {
                tDiffuse: { value: null },
                distortion: { value: 0.12 }
            },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D tDiffuse;
                uniform float distortion;
                varying vec2 vUv;
                void main() {
                    vec2 uv = vUv * 2.0 - 1.0;
                    float r = dot(uv, uv);
                    vec2 distortedUv = uv * (1.0 + r * distortion);
                    distortedUv = (distortedUv + 1.0) * 0.5;
                    if (distortedUv.x < 0.0 || distortedUv.x > 1.0 || distortedUv.y < 0.0 || distortedUv.y > 1.0) {
                        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
                    } else {
                        gl_FragColor = texture2D(tDiffuse, distortedUv);
                    }
                }
            `
        };
        const curvePass = new THREE.ShaderPass(curvatureShader);
        curvePass.renderToScreen = true;
        this.composer.addPass(curvePass);
        filmPass.renderToScreen = false;
    },

    startGame: function () {
        this.gameStarted = true;
        Promise.resolve(this.renderer.domElement.requestPointerLock()).catch(() => { });

        if (window.AudioController) window.AudioController.init(this.camera);
        if (window.MapGenerator) window.MapGenerator.generate(this.scene);
        if (window.Player) window.Player.init(this.camera, this.playerLight);

        if (window.Player) {
            window.Player.x = 0;
            window.Player.z = 0;
        }

        if (window.Monster1) window.Monster1.init(this.scene);
        if (window.Monster2) window.Monster2.init(this.scene);
        if (window.Monster3) window.Monster3.init(this.scene);

        this.applyHorrorProgressionImmediate();
        this.animate();
    },

    _getObjectiveProgressRatio: function () {
        if (!window.Player || !window.Config) return 0;
        const total = (window.Config.TOTAL_CASSETTES || 3) + (window.Config.TOTAL_FUSES || 2);
        if (total === 0) return 1;
        const collected = (window.Player.cassettesCollected || 0) + (window.Player.fusesActivated || 0);
        return Math.max(0, Math.min(1, collected / total));
    },

    updateHorrorProgressionTargets: function () {
        const progress = this._getObjectiveProgressRatio();
        const startBrightness = window.Config.START_BRIGHTNESS_MULTIPLIER || 1.5;
        const endBrightness = window.Config.END_BRIGHTNESS_MULTIPLIER || 1.0;

        this.targetMonsterAggression = progress;
        this.targetHorrorBrightness = startBrightness + ((endBrightness - startBrightness) * progress);
    },

    applyHorrorProgressionImmediate: function () {
        this.updateHorrorProgressionTargets();
        this.horrorBrightness = this.targetHorrorBrightness;
        this.monsterAggression = this.targetMonsterAggression;
        this._applyHorrorProgressionVisuals();
        this._applyMonsterAggression();
    },

    _applyHorrorProgressionVisuals: function () {
        const brightness = this.horrorBrightness || 1.0;
        const fogScale = Math.max(0.75, brightness);

        if (this.renderer) {
            this.renderer.toneMappingExposure = brightness;
        }
        if (this.ambientLight) {
            this.ambientLight.intensity = brightness;
        }
        if (this.playerLight) {
            this.playerLight.intensity = 0.8 * brightness;
        }
        if (this.scene) {
            const fogColor = new THREE.Color(window.Config.FOG_COLOR).multiplyScalar(fogScale);
            this.scene.background = fogColor.clone();
            if (this.scene.fog) {
                this.scene.fog.color.copy(fogColor);
            }
        }
        if (window.MapGenerator && window.MapGenerator.setEnvironmentBrightness) {
            window.MapGenerator.setEnvironmentBrightness(brightness);
        }
    },

    _applyMonsterAggression: function () {
        const aggression = this.monsterAggression || 0;
        if (window.Monster1 && window.Monster1.setProgression) window.Monster1.setProgression(aggression);
        if (window.Monster2 && window.Monster2.setProgression) window.Monster2.setProgression(aggression);
        if (window.Monster3 && window.Monster3.setProgression) window.Monster3.setProgression(aggression);
    },

    updateHorrorProgression: function (delta) {
        if (!this.gameStarted) return;

        this.updateHorrorProgressionTargets();

        const lerpFactor = Math.min(1, delta * 1.75);
        this.horrorBrightness += (this.targetHorrorBrightness - this.horrorBrightness) * lerpFactor;
        this.monsterAggression += (this.targetMonsterAggression - this.monsterAggression) * lerpFactor;

        this._applyHorrorProgressionVisuals();
        this._applyMonsterAggression();
    },

    handleLocalMonsterKill: function (monsterId) {
        if (!window.Player || window.Player.isDead) return;

        window.Player.isDead = true;

        if (window.AudioController) {
            if (monsterId === 2 && window.AudioController.playJumpscare2) {
                window.AudioController.playJumpscare2();
            } else if (monsterId === 3 && window.AudioController.playJumpscare3) {
                window.AudioController.playJumpscare3();
            } else if (window.AudioController.playJumpscare) {
                window.AudioController.playJumpscare();
            }
        }

        const jumpscare = document.getElementById('jumpscare-screen');
        const hud = document.getElementById('hud');
        if (jumpscare) jumpscare.classList.remove('hidden');
        if (hud) hud.classList.add('hidden');

        const jsImg = jumpscare ? jumpscare.querySelector('img') : null;
        if (jsImg) {
            if (monsterId === 2) jsImg.src = 'assets/ui/jumpscare2.jpg';
            else if (monsterId === 3) jsImg.src = 'assets/ui/jumpscare3.jpg';
            else jsImg.src = 'assets/ui/jumpscare.png';
        }

        setTimeout(() => {
            if (jumpscare) jumpscare.classList.add('hidden');
            location.reload();
        }, 2500);
    },

    onWindowResize: function () {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        if (this.composer) this.composer.setSize(window.innerWidth, window.innerHeight);
    },

    animate: function () {
        requestAnimationFrame(this.animate.bind(this));

        const delta = this.clock.getDelta();
        const player = window.Player;
        if (player) player.update(delta);

        if (window.AudioController) window.AudioController.update(delta);

        const walls = window.MapGenerator && window.MapGenerator.meshes.walls;
        const allTargets = (player && !player.isDead) ? [{
            x: player.x,
            z: player.z,
            isLocal: true,
            isSprinting: player.keys.shift && player.moveVector.lengthSq() > 0.01,
            isCrouching: player.keys.alt,
            isBlinking: player.isBlinking
        }] : [];

        if (walls) {
            if (window.Monster1) window.Monster1.update(delta, player, walls, false, allTargets);
            if (window.Monster2) window.Monster2.update(delta, player, walls, false, allTargets);
            if (window.Monster3) window.Monster3.update(delta, player, walls, false, allTargets);
        }

        if (window.MapGenerator && window.MapGenerator.noiseMaterial) {
            window.MapGenerator.noiseMaterial.uniforms.time.value += delta;
        }

        this.updateHorrorProgression(delta);

        if (window.Player && window.Player.isBlinking) {
            this.timeAccumulator += delta;
            const frameInterval = 1.0 / 12;
            if (this.timeAccumulator >= frameInterval) {
                this.composer.render(delta);
                this.timeAccumulator = this.timeAccumulator % frameInterval;
            }
        } else {
            this.composer.render(delta);
            this.timeAccumulator = 0;
        }
    }
};

window.onload = () => Main.init();
window.Main = Main;
