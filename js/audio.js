// js/audio.js
window.AudioController = {
    listener: null,
    ambientSound: null,
    heartbeatSound: null,
    jumpscareSound: null,
    jumpscare2Sound: null,
    jumpscare3Sound: null,
    grabSound: null,
    joySound: null,

    heartbeatTimer: 0,
    fearLevel: 0.0,
    baseBPM: 60,
    panicBPM: 170,            // Пульс стучит еще быстрее в пике
    targetFearLevel: 0.0,

    isInitialized: false,

    init: function (camera) {
        this.listener = new THREE.AudioListener();
        camera.add(this.listener);

        // --- ЭФФЕКТ РАДИО ---
        // Создаем цепочку фильтров для "телефонного/радио" звучания
        const context = this.listener.context;
        this.radioFilter = context.createBiquadFilter();
        this.radioFilter.type = 'bandpass';
        this.radioFilter.frequency.value = 1200; // Более "коробочный" звук
        this.radioFilter.Q.value = 2.5; // Сужаем полосу для выраженного эффекта

        // Добавляем небольшой перегруз (дисторшн) для аутентичности
        this.radioDistortion = context.createWaveShaper();
        function makeDistortionCurve(amount) {
            let k = typeof amount === 'number' ? amount : 50,
                n_samples = 44100,
                curve = new Float32Array(n_samples),
                deg = Math.PI / 180,
                i = 0,
                x;
            for (; i < n_samples; ++i) {
                x = i * 2 / n_samples - 1;
                curve[i] = (3 + k) * x * 20 * deg / (Math.PI + k * Math.abs(x));
            }
            return curve;
        };
        this.radioDistortion.curve = makeDistortionCurve(10);
        this.radioDistortion.oversample = '4x';

        // --- ГУЛ ЛАМП ---
        this.lampHum = context.createOscillator();
        this.lampGain = context.createGain();
        this.lampHum.type = 'sawtooth';
        this.lampHum.frequency.value = 50; // 50Гц гул электричества
        const humFilter = context.createBiquadFilter();
        humFilter.type = 'lowpass'; humFilter.frequency.value = 200;
        this.lampHum.connect(humFilter);
        humFilter.connect(this.lampGain);
        this.lampGain.connect(this.radioFilter); // Также пропускаем через радио-фильтр
        this.lampGain.gain.value = 0.05; // Тихий фоновый гул
        this.lampHum.start();

        // Соединяем: Listener -> Filter -> Distortion -> Destination
        // THREE.js по умолчанию соединяет listener.gain к destination. 
        // Нам нужно вклиниться в эту цепь.
        setTimeout(() => {
            this.listener.gain.disconnect();
            this.listener.gain.connect(this.radioFilter);
            this.radioFilter.connect(this.radioDistortion);
            this.radioDistortion.connect(context.destination);
        }, 100);

        this.ambientSound = new THREE.Audio(this.listener);
        this.heartbeatSound = new THREE.Audio(this.listener);

        const audioLoader = new THREE.AudioLoader();

        this.jumpscareSound = new THREE.Audio(this.listener);
        audioLoader.load('assets/audio/jumpscare.mp3', (buffer) => {
            this.jumpscareSound.setBuffer(buffer);
            this.jumpscareSound.setVolume(1.0);
        });

        this.jumpscare2Sound = new THREE.Audio(this.listener);
        audioLoader.load('assets/audio/jumpscare2.mp3', (buffer) => {
            this.jumpscare2Sound.setBuffer(buffer);
            this.jumpscare2Sound.setVolume(1.0);
        });

        this.jumpscare3Sound = new THREE.Audio(this.listener);
        audioLoader.load('assets/audio/jumpscare3.mp3', (buffer) => {
            this.jumpscare3Sound.setBuffer(buffer);
            this.jumpscare3Sound.setVolume(1.0);
        });

        this.joySound = new THREE.Audio(this.listener);
        audioLoader.load('assets/audio/joy.mp3', (buffer) => {
            this.joySound.setBuffer(buffer);
            this.joySound.setVolume(1.0);
        });

        audioLoader.load('assets/audio/ambient_loop.wav', (buffer) => {
            this.ambientSound.setBuffer(buffer);
            this.ambientSound.setLoop(true);
            this.ambientSound.setVolume(0.15);
            this.ambientSound.play();
        });

        audioLoader.load('assets/audio/heartbeat.mp3', (buffer) => {
            this.heartbeatSound.setBuffer(buffer);
            this.heartbeatSound.setVolume(0.0);
        });

        this.grabSound = new THREE.Audio(this.listener);
        audioLoader.load('assets/audio/grab.mp3', (buffer) => {
            this.grabSound.setBuffer(buffer);
            this.grabSound.setVolume(1.0);
        });

        this.isInitialized = true;
    },

    // Математика страха
    calculateFearForMonster: function (player, monster, wallsMesh) {
        if (!monster || !monster.group) return 0;

        let monsterFear = 0;
        const distToMonster = Math.hypot(player.x - monster.x, player.z - monster.z);
        const maxHearDist = 25; // С какого расстояния начинаем бояться звуков

        // Фактор дистанции (от 0.0 до 1.0, где 1.0 - монстр в упор)
        const distFactor = Math.max(0, 1.0 - (distToMonster / maxHearDist));

        // 1. ВИДИМ ЛИ МЫ МОНСТРА? (Проверка направления взгляда игрока)
        const playerForward = new THREE.Vector3(0, 0, -1).applyQuaternion(player.camera.quaternion).normalize();
        const dirToMonster = new THREE.Vector3(monster.x - player.x, 0, monster.z - player.z).normalize();

        // Dot Product > 0.4 означает, что монстр в поле нашего зрения
        const playerSeesMonster = playerForward.dot(dirToMonster) > 0.4;

        // Проверяем стены (может он за стеной)
        let noWallBetween = true;
        if (monster.raycaster) {
            monster.raycaster.set(new THREE.Vector3(player.x, window.Config.PLAYER_HEIGHT, player.z), dirToMonster);
            const intersects = monster.raycaster.intersectObject(wallsMesh);
            noWallBetween = !(intersects.length > 0 && intersects[0].distance < distToMonster);
        }

        if (playerSeesMonster && noWallBetween) {
            monsterFear += distFactor * 0.4; // +40% макс за визуал
        }

        // 2. СЛЫШИМ ЛИ МЫ ЕГО?
        if (monster.state === 'WANDER' || monster.state === 'SEARCH') {
            monsterFear += distFactor * 0.3; // +30% макс за жуткие звуки покоя
        } else if (monster.state === 'CHASE') {
            monsterFear += distFactor * 0.7; // +70% макс за звуки погони
        }

        return monsterFear;
    },

    update: function (delta) {
        if (!this.isInitialized) return;

        let totalFear = 0;
        if (window.Player && window.MapGenerator.meshes.walls) {
            if (window.Monster1) totalFear += this.calculateFearForMonster(window.Player, window.Monster1, window.MapGenerator.meshes.walls);
            if (window.Monster2) totalFear += this.calculateFearForMonster(window.Player, window.Monster2, window.MapGenerator.meshes.walls);
            if (window.Monster3) totalFear += this.calculateFearForMonster(window.Player, window.Monster3, window.MapGenerator.meshes.walls);
        }

        // 3. ОГРАНИЧЕНИЕ И СГЛАЖИВАНИЕ
        this.targetFearLevel = Math.min(1.0, totalFear);

        // Управление визуальными эффектами (CSS)
        const vignette = document.getElementById('fear-vignette');
        if (vignette) {
            // Прозрачность виньетки зависит от страха
            vignette.style.opacity = this.targetFearLevel * 0.8;
        }

        // Включаем тряску, если страх больше 50%
        if (this.targetFearLevel > 0.5) {
            document.body.classList.add('high-fear');
        } else {
            document.body.classList.remove('high-fear');
        }

        // Плавное изменение уровня страха
        const fearSpeed = this.targetFearLevel > this.fearLevel ? 1.0 : 0.3;
        this.fearLevel += (this.targetFearLevel - this.fearLevel) * fearSpeed * delta;

        const currentBPM = this.baseBPM + (this.panicBPM - this.baseBPM) * this.fearLevel;
        const beatInterval = 60.0 / currentBPM;

        this.heartbeatTimer += delta;

        if (this.heartbeatTimer >= beatInterval) {
            this.heartbeatTimer = 0;
            this.playHeartbeat();
        }
    },

    playHeartbeat: function () {
        if (!this.heartbeatSound.buffer) return;

        // Громкость пульса: если страха нет (0%), громкость тоже 0
        const volume = this.fearLevel * 1.5;

        if (this.heartbeatSound.isPlaying) {
            this.heartbeatSound.stop();
        }

        // Звучит только если есть хотя бы капля страха
        if (volume > 0.05) {
            this.heartbeatSound.setVolume(volume);
            this.heartbeatSound.play();
        }
    },

    playJumpscare: function () {
        if (this.jumpscareSound.buffer && !this.jumpscareSound.isPlaying) {
            if (this.ambientSound.isPlaying) this.ambientSound.stop();
            if (this.heartbeatSound.isPlaying) this.heartbeatSound.stop();
            this.jumpscareSound.play();
        }
    },

    playJumpscare2: function () {
        if (this.jumpscare2Sound.buffer && !this.jumpscare2Sound.isPlaying) {
            if (this.ambientSound.isPlaying) this.ambientSound.stop();
            if (this.heartbeatSound.isPlaying) this.heartbeatSound.stop();
            this.jumpscare2Sound.play();
        }
    },

    playJumpscare3: function () {
        if (this.jumpscare3Sound && this.jumpscare3Sound.buffer && !this.jumpscare3Sound.isPlaying) {
            if (this.ambientSound.isPlaying) this.ambientSound.stop();
            if (this.heartbeatSound.isPlaying) this.heartbeatSound.stop();
            this.jumpscare3Sound.play();
        }
    },

    playCassetteGrab: function () {
        if (!this.listener) return;
        const ctx = this.listener.context;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.1);

        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);

        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.1);
    },

    playFuseActivate: function (isFinal) {
        if (!this.listener) return;
        const ctx = this.listener.context;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.type = 'square';
        osc.frequency.setValueAtTime(isFinal ? 80 : 100, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(20, ctx.currentTime + 0.4);

        gain.gain.setValueAtTime(0.4, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4);

        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.4);

        if (window.Main && window.Main.ambientLight) {
            const originalIntensity = window.Main.ambientLight.intensity;
            let flashes = isFinal ? 6 : 3;
            let toggle = true;
            const flashInterval = setInterval(() => {
                window.Main.ambientLight.intensity = toggle ? originalIntensity * 3 : 0.1;
                if (window.Main.playerLight) {
                    window.Main.playerLight.intensity = toggle ? 1.5 : 0.2;
                }
                toggle = !toggle;
                flashes--;
                if (flashes <= 0) {
                    clearInterval(flashInterval);
                    window.Main.ambientLight.intensity = originalIntensity;
                    if (window.Main.playerLight) window.Main.playerLight.intensity = 0.8 * (window.Main.horrorBrightness || 1);
                    if (isFinal && window.Main.scene && window.Main.scene.fog) {
                        window.Main.scene.fog.color.setHex(0x2a0505);
                        window.Main.scene.background.setHex(0x2a0505);
                    }
                }
            }, 100);
        }
    },

    playJoy: function () {
        if (this.joySound && this.joySound.buffer && !this.joySound.isPlaying) {
            if (this.ambientSound && this.ambientSound.isPlaying) this.ambientSound.stop();
            if (this.heartbeatSound && this.heartbeatSound.isPlaying) this.heartbeatSound.stop();
            if (window.Monster1 && window.Monster1.idleAudio && window.Monster1.idleAudio.isPlaying) window.Monster1.idleAudio.stop();
            if (window.Monster1 && window.Monster1.chaseAudio && window.Monster1.chaseAudio.isPlaying) window.Monster1.chaseAudio.stop();
            if (window.Monster2 && window.Monster2.idleAudio && window.Monster2.idleAudio.isPlaying) window.Monster2.idleAudio.stop();
            if (window.Monster2 && window.Monster2.searchAudio && window.Monster2.searchAudio.isPlaying) window.Monster2.searchAudio.stop();
            if (window.Monster2 && window.Monster2.freezeAudio && window.Monster2.freezeAudio.isPlaying) window.Monster2.freezeAudio.stop();
            if (window.Monster3 && window.Monster3.idleAudio && window.Monster3.idleAudio.isPlaying) window.Monster3.idleAudio.stop();
            if (window.Monster3 && window.Monster3.searchAudio && window.Monster3.searchAudio.isPlaying) window.Monster3.searchAudio.stop();

            this.joySound.play();
        }
    }
};