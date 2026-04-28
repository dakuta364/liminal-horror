// js/monster2.js
window.Monster2 = {
    group: null,
    limbs: {},
    x: -45, z: -45,
    targetX: -45, targetZ: -45,
    targetR: 0,
    state: 'WANDER',
    target: new THREE.Vector3(),
    lastKnownPlayerPos: new THREE.Vector3(),
    noiseTarget: null,

    speed: 6.0,
    searchSpeed: 11.5,
    chaseSpeed: 18.5,
    memoryTimer: 0,

    animTime: 0,
    walkCycle: 0,
    freezeShake: 0,
    raycaster: new THREE.Raycaster(),

    idleAudio: null, searchAudio: null, freezeAudio: null, audioLoaded: false,
    wasMoving: true,

    pathUpdateTimer: 0,
    currentWaypoint: new THREE.Vector3(),

    isVisible: false,        // видит ли игрок монстра сейчас
    isMoving: true,          // может ли монстр двигаться в данный момент
    playerLookDir: new THREE.Vector3(),
    dirToMonster: new THREE.Vector3(),
    aggroRange: 18,
    loseRange: 25,
    chaseMemoryDuration: 3.0,
    baseSpeed: 6.0,
    baseSearchSpeed: 11.5,
    baseChaseSpeed: 18.5,

    init: function (scene) {
        this.group = new THREE.Group();
        this.limbs = {};

        // Материалы - Гнилая кожа и абсолютная тьма
        const skinMat = new THREE.MeshStandardMaterial({
            color: 0x050a05, // Глубокий, почти черный темно-зеленый
            roughness: 0.1,
            metalness: 0.1,
            emissive: 0x010301 // Слабый зеленый отсвет
        });
        const darkMat = new THREE.MeshStandardMaterial({ color: 0x010101, roughness: 1.0 });
        const eyeMat = new THREE.MeshBasicMaterial({ color: 0xeeeeee }); // тускло-белые точк

        // --- Торс (Вытянутый, изуродованный, наклонен вперед) ---
        const torsoGeo = new THREE.CylinderGeometry(0.2, 0.1, 1.4, 7);
        this.limbs.torso = new THREE.Mesh(torsoGeo, skinMat);
        this.limbs.torso.position.y = 1.2;
        this.limbs.torso.rotation.x = 0.3; // сильно сгорблен
        this.group.add(this.limbs.torso);

        // --- Голова (Сломана набок, огромная черная пасть) ---
        const headGroup = new THREE.Group();
        headGroup.position.set(0, 0.8, 0.15); // на конце шеи
        this.limbs.torso.add(headGroup);
        this.limbs.head = headGroup;

        const skullGeo = new THREE.SphereGeometry(0.28, 12, 10);
        const skull = new THREE.Mesh(skullGeo, skinMat);
        headGroup.add(skull);

        // Ввалившиеся глаза
        const eyeSocketGeo = new THREE.CylinderGeometry(0.06, 0.02, 0.1, 8);
        const eyeL = new THREE.Mesh(eyeSocketGeo, darkMat);
        eyeL.position.set(-0.1, 0.05, 0.24);
        eyeL.rotation.x = Math.PI / 2;
        headGroup.add(eyeL);

        const eyeR = new THREE.Mesh(eyeSocketGeo, darkMat);
        eyeR.position.set(0.1, 0.05, 0.24);
        eyeR.rotation.x = Math.PI / 2;
        headGroup.add(eyeR);

        // Светящиеся зрачки (глубоко внутри)
        const pupilGeo = new THREE.SphereGeometry(0.015, 4, 4);
        const pupilL = new THREE.Mesh(pupilGeo, eyeMat);
        pupilL.position.set(0, -0.04, 0);
        eyeL.add(pupilL);
        const pupilR = new THREE.Mesh(pupilGeo, eyeMat);
        pupilR.position.set(0, -0.04, 0);
        eyeR.add(pupilR);

        // Распахнутая нечеловеческая челюсть
        const jawGeo = new THREE.BoxGeometry(0.3, 0.4, 0.2);
        const jaw = new THREE.Mesh(jawGeo, darkMat);
        jaw.position.set(0, -0.25, 0.15);
        jaw.rotation.x = -0.3; // открыта настежь
        headGroup.add(jaw);

        // Метод для создания шарнирных конечностей
        const createArm = (side) => {
            const shoulder = new THREE.Group();
            shoulder.position.set(side * 0.25, 0.6, 0);
            this.limbs.torso.add(shoulder);

            const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 1.2, 5), skinMat);
            upperArm.position.y = -0.6;
            shoulder.add(upperArm);

            const elbow = new THREE.Group();
            elbow.position.set(0, -1.2, 0);
            shoulder.add(elbow);

            const lowerArm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.015, 1.4, 5), skinMat);
            lowerArm.position.y = -0.7;
            elbow.add(lowerArm);

            // Острые когти/пальцы
            const clawGeo = new THREE.ConeGeometry(0.02, 0.4, 4);
            const claw1 = new THREE.Mesh(clawGeo, darkMat);
            claw1.position.set(0, -1.5, 0.05);
            claw1.rotation.x = 0.2;
            elbow.add(claw1);
            const claw2 = new THREE.Mesh(clawGeo, darkMat);
            claw2.position.set(0, -1.5, -0.05);
            claw2.rotation.x = -0.2;
            elbow.add(claw2);

            return { shoulder, elbow };
        };

        const leftArm = createArm(-1);
        this.limbs.armL = leftArm.shoulder;
        this.limbs.elbowL = leftArm.elbow;

        const rightArm = createArm(1);
        this.limbs.armR = rightArm.shoulder;
        this.limbs.elbowR = rightArm.elbow;

        // Ноги (выгнутые назад колени, как у козла/собаки)
        const createLeg = (side) => {
            const hip = new THREE.Group();
            hip.position.set(side * 0.15, -0.6, 0);
            this.limbs.torso.add(hip);

            const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.05, 0.8, 6), skinMat);
            thigh.position.y = -0.4;
            hip.add(thigh);

            const knee = new THREE.Group();
            knee.position.set(0, -0.8, 0);
            hip.add(knee);

            const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, 1.0, 6), skinMat);
            calf.position.y = -0.5;
            knee.add(calf);

            return { hip, knee };
        };

        const leftLeg = createLeg(-1);
        this.limbs.legL = leftLeg.hip;
        this.limbs.kneeL = leftLeg.knee;

        const rightLeg = createLeg(1);
        this.limbs.legR = rightLeg.hip;
        this.limbs.kneeR = rightLeg.knee;

        scene.add(this.group);

        this.x = -45; this.z = -45;
        this.target.set(-40, 0, -40);

        this.setupAudio();
    },

    setupAudio: function () {
        if (!window.AudioController || !window.AudioController.listener) return;
        const listener = window.AudioController.listener;
        this.idleAudio = new THREE.PositionalAudio(listener);
        this.searchAudio = new THREE.PositionalAudio(listener);
        this.freezeAudio = new THREE.PositionalAudio(listener);

        this.idleAudio.setDistanceModel('linear');
        this.idleAudio.setRefDistance(2);
        this.idleAudio.setMaxDistance(20);

        this.searchAudio.setDistanceModel('linear');
        this.searchAudio.setRefDistance(2);
        this.searchAudio.setMaxDistance(30);

        this.freezeAudio.setDistanceModel('linear');
        this.freezeAudio.setRefDistance(2);
        this.freezeAudio.setMaxDistance(25);

        this.group.add(this.idleAudio);
        this.group.add(this.searchAudio);
        this.group.add(this.freezeAudio);

        const loader = new THREE.AudioLoader();
        loader.load('assets/audio/monster2_idle.mp3', (buffer) => {
            this.idleAudio.setBuffer(buffer); this.idleAudio.setLoop(true);
            this.idleAudio.setVolume(0.3); this.idleAudio.play();
            this.audioLoaded = true;
        });
        loader.load('assets/audio/monster2_search.mp3', (buffer) => {
            this.searchAudio.setBuffer(buffer); this.searchAudio.setLoop(true);
            this.searchAudio.setVolume(0.0); this.searchAudio.play();
        });
        loader.load('assets/audio/monster2_freeze.mp3', (buffer) => {
            this.freezeAudio.setBuffer(buffer);
            this.freezeAudio.setVolume(0.6);
        });
    },

    setProgression: function (progress) {
        const p = Math.max(0, Math.min(1, progress || 0));
        this.speed = this.baseSpeed + (0.8 * p);
        this.searchSpeed = this.baseSearchSpeed + (1.6 * p);
        this.chaseSpeed = this.baseChaseSpeed + (2.0 * p);
        this.aggroRange = 18 + (3 * p);
        this.loseRange = 25 + (4 * p);
        this.chaseMemoryDuration = 3.0 + (0.8 * p);
    },

    pickRandomTarget: function () {
        if (!window.Player || !window.MapGenerator) return;
        const size = window.Config.MAP_SIZE;
        const unit = window.Config.UNIT_SIZE;
        const halfMap = (size * unit) / 2;

        let c, r;
        for (let i = 0; i < 50; i++) {
            c = Math.floor(Math.random() * size);
            r = Math.floor(Math.random() * size);
            if (!window.MapGenerator.grid[c][r].isWall) break;
        }

        const targetX = (c * unit) - halfMap + (unit / 2);
        const targetZ = (r * unit) - halfMap + (unit / 2);

        this.target.set(targetX, 0, targetZ);
        this.state = 'WANDER';
        this.pathUpdateTimer = 0;
    },

    hearNoise: function (position) {
        if (this.state === 'CHASE' || !this.isMoving) return;
        this.noiseTarget = position.clone();
        this.state = 'SEARCH';
        this.target.copy(position);
        this.pathUpdateTimer = 0;
    },

    checkVisibility: function (wallsMesh, allTargets) {
        if (!allTargets) return false;
        let visible = false;

        for (let target of allTargets) {
            if (!target.isLocal) continue;

            const lookDir = new THREE.Vector3(0, 0, -1);
            lookDir.applyQuaternion(window.Player.camera.quaternion);
            lookDir.y = 0;
            lookDir.normalize();

            this.dirToMonster.set(this.x - target.x, 0, this.z - target.z).normalize();

            // Если любой из игроков моргает - он не видит монстра
            if (target.isBlinking) continue;

            if (lookDir.dot(this.dirToMonster) > 0.3) {
                const origin = new THREE.Vector3(target.x, 1.6, target.z);
                const direction = new THREE.Vector3(this.x - target.x, 0, this.z - target.z).normalize();
                const distance = Math.hypot(this.x - target.x, this.z - target.z);

                this.raycaster.set(origin, direction);
                const intersects = this.raycaster.intersectObject(wallsMesh);
                if (intersects.length === 0 || intersects[0].distance > distance) {
                    visible = true;
                    break;
                }
            }
        }

        this.isVisible = visible;
        return visible;
    },

    getNextWaypoint: function (startX, startZ, endX, endZ) {
        const size = window.Config.MAP_SIZE;
        const unit = window.Config.UNIT_SIZE;
        const halfMap = (size * unit) / 2;
        let startC = Math.floor((startX + halfMap) / unit);
        let startR = Math.floor((startZ + halfMap) / unit);
        let endC = Math.floor((endX + halfMap) / unit);
        let endR = Math.floor((endZ + halfMap) / unit);
        startC = Math.max(0, Math.min(size - 1, startC));
        startR = Math.max(0, Math.min(size - 1, startR));
        endC = Math.max(0, Math.min(size - 1, endC));
        endR = Math.max(0, Math.min(size - 1, endR));
        if (startC === endC && startR === endR) return new THREE.Vector3(endX, 0, endZ);
        let queue = [{ c: startC, r: startR, path: [] }];
        let visited = new Set([`${startC},${startR}`]);
        const dirs = [[0, 1], [1, 0], [0, -1], [-1, 0]];
        while (queue.length > 0) {
            let curr = queue.shift();
            if (curr.c === endC && curr.r === endR) {
                if (curr.path.length === 0) return new THREE.Vector3(endX, 0, endZ);
                const nextNode = curr.path[0];
                return new THREE.Vector3((nextNode.c * unit) - halfMap + (unit / 2), 0, (nextNode.r * unit) - halfMap + (unit / 2));
            }
            for (let d of dirs) {
                let nc = curr.c + d[0]; let nr = curr.r + d[1];
                if (nc >= 0 && nc < size && nr >= 0 && nr < size) {
                    if (!window.MapGenerator.grid[nc][nr].isWall && !visited.has(`${nc},${nr}`)) {
                        visited.add(`${nc},${nr}`);
                        queue.push({ c: nc, r: nr, path: [...curr.path, { c: nc, r: nr }] });
                    }
                }
            }
        }
        return new THREE.Vector3(startX, 0, startZ);
    },

    update: function (delta, localPlayer, wallsMesh, isClient, allTargets) {
        if (!this.group) return;

        if (isClient) {
            if (this.targetX !== undefined) {
                const d = Math.hypot(this.x - this.targetX, this.z - this.targetZ);
                if (d > 10) { this.x = this.targetX; this.z = this.targetZ; }
                this.x += (this.targetX - this.x) * delta * 15;
                this.z += (this.targetZ - this.z) * delta * 15;
            }
            if (this.group && this.targetR !== undefined) {
                let rotDiff = this.targetR - this.group.rotation.y;
                while (rotDiff > Math.PI) rotDiff -= Math.PI * 2;
                while (rotDiff < -Math.PI) rotDiff += Math.PI * 2;
                this.group.rotation.y += rotDiff * delta * 10;
            }
        } else {
            // ЛОГИКА ХОСТА
            if (allTargets && allTargets.length > 0) {
                this.checkVisibility(wallsMesh, allTargets);
                this.isMoving = !this.isVisible;

                // Находим ближайшую живую цель для преследования
                let closetT = null;
                let minDist = Infinity;
                for (let t of allTargets) {
                    if (t.isDead) continue;
                    const d = Math.hypot(t.x - this.x, t.z - this.z);
                    if (d < minDist) { minDist = d; closetT = t; }
                }

                if (closetT) {
                    // Агрессия наступает, если игрок довольно близко (18 метров)
                    if (minDist < this.aggroRange) {
                        this.state = 'CHASE';
                        this.target.set(closetT.x, 0, closetT.z);
                        this.memoryTimer = this.chaseMemoryDuration; // Сбрасываем таймер памяти при контакте
                    } else if (this.state === 'CHASE') {
                        // Если игрок ушел дальше 25 метров, включаем таймер потери
                        if (minDist > this.loseRange) {
                            this.memoryTimer -= delta;
                            if (this.memoryTimer <= 0) {
                                this.state = 'WANDER';
                                this.pickRandomTarget();
                            }
                        } else {
                            // Если игрок между 18 и 25 метрами - монстр всё еще идет по следу
                            this.target.set(closetT.x, 0, closetT.z);
                        }
                    }
                }
            }

            if (this.isMoving) {
                this.pathUpdateTimer -= delta;
                if (this.pathUpdateTimer <= 0) {
                    this.currentWaypoint = this.getNextWaypoint(this.x, this.z, this.target.x, this.target.z);
                    this.pathUpdateTimer = 0.3;
                }

                const dx = this.currentWaypoint.x - this.x;
                const dz = this.currentWaypoint.z - this.z;
                const distToW = Math.hypot(dx, dz);
                const currentSpeed = (this.state === 'CHASE' ? this.chaseSpeed : (this.state === 'SEARCH' ? this.searchSpeed : this.speed));

                if (distToW > 0.2) {
                    this.x += (dx / distToW) * currentSpeed * delta;
                    this.z += (dz / distToW) * currentSpeed * delta;
                    const tRot = Math.atan2(dx, dz);
                    let rDiff = tRot - this.group.rotation.y;
                    while (rDiff > Math.PI) rDiff -= Math.PI * 2;
                    while (rDiff < -Math.PI) rDiff += Math.PI * 2;
                    this.group.rotation.y += rDiff * 10 * delta;
                } else if (this.state === 'WANDER' || this.state === 'SEARCH') {
                    this.pickRandomTarget();
                }
            }
        }
        // Локальный скример
        if (localPlayer && !localPlayer.isDead) {
            const distToLocal = Math.hypot(localPlayer.x - this.x, localPlayer.z - this.z);
            if (distToLocal < 1.3) {
                window.Main.handleLocalMonsterKill(2, true);
            }
        }

        // Анимации
        let shakeX = 0, shakeZ = 0;
        if (this.isMoving) {
            const curSpd = (this.state === 'CHASE' ? this.chaseSpeed : (this.state === 'SEARCH' ? this.searchSpeed : this.speed));
            this.walkCycle += delta * curSpd * 2.5;
            const walkSin = Math.sin(this.walkCycle);
            const walkCos = Math.cos(this.walkCycle);

            this.limbs.legL.rotation.x = walkSin * 0.6 - 0.2;
            this.limbs.kneeL.rotation.x = Math.abs(walkCos) * 0.8;
            this.limbs.legR.rotation.x = -walkSin * 0.6 - 0.2;
            this.limbs.kneeR.rotation.x = Math.abs(walkSin) * 0.8;
            this.limbs.torso.rotation.y = walkCos * 0.2;
            this.limbs.torso.position.y = 1.3 - Math.abs(walkSin) * 0.2;
            this.limbs.head.rotation.z = Math.PI / 4 + (Math.random() - 0.5) * 0.1;
        } else {
            if (this.wasMoving && !isClient && this.audioLoaded) {
                if (this.freezeAudio.isPlaying) this.freezeAudio.stop();
                this.freezeAudio.play();
            }
            this.freezeShake += delta * 10;
            shakeX = Math.sin(this.freezeShake * 20) * 0.003;
            shakeZ = Math.cos(this.freezeShake * 15) * 0.003;
        }

        this.wasMoving = this.isMoving;

        // --- ОБНОВЛЕНИЕ ЗВУКА ---
        if (this.audioLoaded && !isClient) {
            const isHunting = (this.state === 'CHASE' || this.state === 'SEARCH');
            const targetSearchVol = isHunting ? 1.0 : 0.0;
            const targetIdleVol = isHunting ? 0.0 : 1.0;

            this.searchAudio.gain.gain.linearRampToValueAtTime(targetSearchVol, this.searchAudio.context.currentTime + 0.1);
            this.idleAudio.gain.gain.linearRampToValueAtTime(targetIdleVol, this.idleAudio.context.currentTime + 0.1);
        }

        const floorH = window.MapGenerator.getCellAtPosition(this.x, this.z).floorHeight + 0.6;
        this.group.position.set(this.x + shakeX, floorH + (this.isMoving ? 0 : Math.sin(this.freezeShake * 30) * 0.02), this.z + shakeZ);
    }
};
