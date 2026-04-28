// js/monster.js
window.Monster1 = {
    group: null,
    limbs: {},
    x: 45, z: 45,
    targetX: 45, targetZ: 45,
    targetR: 0,
    state: 'WANDER',
    target: new THREE.Vector3(),
    lastKnownPlayerPos: new THREE.Vector3(),

    speed: 1.5,
    searchSpeed: 3.0,
    chaseSpeed: 6.5,  // Сделал бег еще чуть быстрее для эффекта паники

    animTime: 0,
    raycaster: new THREE.Raycaster(),

    idleAudio: null, chaseAudio: null, audioLoaded: false,

    chaseMemoryTimer: 0,
    pathUpdateTimer: 0,
    currentWaypoint: new THREE.Vector3(),
    visibleRange: 18,
    sprintSenseRange: 25,
    chaseMemoryDuration: 3.5,
    baseSpeed: 1.5,
    baseSearchSpeed: 3.0,
    baseChaseSpeed: 6.5,

    init: function (scene) {
        this.group = new THREE.Group();

        // 1. ЖУТКИЕ МАТЕРИАЛЫ
        // flatShading дает угловатые, резкие тени, как у истощенного существа
        const bodyMat = new THREE.MeshStandardMaterial({
            color: 0x020202, // Почти угольно-черный
            roughness: 1.0,
            flatShading: true
        });

        // Светящиеся глаза, которые будут пробивать туман
        const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

        // 2. ИСКАЖЕННАЯ ГЕОМЕТРИЯ
        const torsoGeo = new THREE.CylinderGeometry(0.25, 0.05, 1.6, 5); // Широкие плечи, сужается к талии
        const neckGeo = new THREE.CylinderGeometry(0.02, 0.06, 0.7, 4);  // Длинная, неестественно тонкая шея
        const headGeo = new THREE.DodecahedronGeometry(0.18);            // Угловатый череп вместо гладкого шара
        const upperLimbGeo = new THREE.CylinderGeometry(0.05, 0.02, 1.1, 4); // Костлявые плечи и бедра
        const lowerLimbGeo = new THREE.CylinderGeometry(0.03, 0.01, 1.3, 4); // Тонкие как лезвия голени/предплечья
        const clawGeo = new THREE.ConeGeometry(0.02, 0.6, 4);            // Острые когти

        // --- СБОРКА СКЕЛЕТА ---

        // Торс
        this.limbs.torso = new THREE.Group();
        this.group.add(this.limbs.torso);

        const torsoMesh = new THREE.Mesh(torsoGeo, bodyMat);
        torsoMesh.position.y = 0.8;
        this.limbs.torso.add(torsoMesh);

        // Добавляем шипы на спину (выпирающий позвоночник)
        const spikeGeo = new THREE.ConeGeometry(0.04, 0.3, 4);
        for (let i = 0; i < 4; i++) {
            const spike = new THREE.Mesh(spikeGeo, bodyMat);
            spike.position.set(0, 1.2 - (i * 0.3), -0.15); // Располагаем вдоль спины
            spike.rotation.x = -Math.PI / 2.5; // Наклоняем назад
            this.limbs.torso.add(spike);
        }

        // Шея и Голова
        this.limbs.neck = new THREE.Group();
        this.limbs.neck.position.set(0, 1.5, 0.1);
        this.limbs.torso.add(this.limbs.neck);

        const neckMesh = new THREE.Mesh(neckGeo, bodyMat);
        neckMesh.position.y = 0.35;
        this.limbs.neck.add(neckMesh);

        const headMesh = new THREE.Mesh(headGeo, bodyMat);
        headMesh.position.set(0, 0.75, 0.1);
        headMesh.scale.set(0.8, 1.3, 1.0); // Вытягиваем голову по вертикали
        this.limbs.neck.add(headMesh);

        // Светящиеся глаза
        const eyeGeo = new THREE.SphereGeometry(0.03, 8, 8);
        const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
        eyeL.position.set(-0.06, 0.05, 0.14);
        const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
        eyeR.position.set(0.06, 0.05, 0.14);
        headMesh.add(eyeL);
        headMesh.add(eyeR);

        // Функция для суставов (оставили логику нетронутой)
        const createJoint = (parent, x, y, z, geo, mat, meshOffsetY) => {
            const pivot = new THREE.Group();
            pivot.position.set(x, y, z);
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.y = meshOffsetY;
            pivot.add(mesh);
            parent.add(pivot);
            return pivot;
        };

        // Руки 
        this.limbs.armL = createJoint(this.limbs.torso, -0.3, 1.4, 0, upperLimbGeo, bodyMat, -0.55);
        this.limbs.forearmL = createJoint(this.limbs.armL, 0, -1.1, 0, lowerLimbGeo, bodyMat, -0.65);

        this.limbs.armR = createJoint(this.limbs.torso, 0.3, 1.4, 0, upperLimbGeo, bodyMat, -0.55);
        this.limbs.forearmR = createJoint(this.limbs.armR, 0, -1.1, 0, lowerLimbGeo, bodyMat, -0.65);

        // Добавляем когти на концы предплечий
        const clawL = new THREE.Mesh(clawGeo, bodyMat);
        clawL.position.y = -1.3;
        this.limbs.forearmL.add(clawL);

        const clawR = new THREE.Mesh(clawGeo, bodyMat);
        clawR.position.y = -1.3;
        this.limbs.forearmR.add(clawR);

        // Ноги 
        this.limbs.legL = createJoint(this.group, -0.15, 1.8, -0.2, upperLimbGeo, bodyMat, -0.55);
        this.limbs.calfL = createJoint(this.limbs.legL, 0, -1.1, 0, upperLimbGeo, bodyMat, -0.55);
        this.limbs.calfL.rotation.x = 0.3;

        this.limbs.legR = createJoint(this.group, 0.15, 1.8, -0.2, upperLimbGeo, bodyMat, -0.55);
        this.limbs.calfR = createJoint(this.limbs.legR, 0, -1.1, 0, upperLimbGeo, bodyMat, -0.55);
        this.limbs.calfR.rotation.x = 0.3;

        scene.add(this.group);
        this.target.set(40, 0, 40);
        this.setupAudio();
    },

    setupAudio: function () {
        if (!window.AudioController || !window.AudioController.listener) return;

        const listener = window.AudioController.listener;
        this.idleAudio = new THREE.PositionalAudio(listener);
        this.chaseAudio = new THREE.PositionalAudio(listener);

        this.idleAudio.setDistanceModel('linear');
        this.idleAudio.setRefDistance(2);
        this.idleAudio.setMaxDistance(20);

        this.chaseAudio.setDistanceModel('linear');
        this.chaseAudio.setRefDistance(2);
        this.chaseAudio.setMaxDistance(30);

        this.group.add(this.idleAudio);
        this.group.add(this.chaseAudio);

        const loader = new THREE.AudioLoader();
        loader.load('assets/audio/monster_idle.mp3', (buffer) => {
            this.idleAudio.setBuffer(buffer); this.idleAudio.setLoop(true);
            this.idleAudio.setVolume(1.0); this.idleAudio.play();
            this.audioLoaded = true;
        });
        loader.load('assets/audio/monster_chase.mp3', (buffer) => {
            this.chaseAudio.setBuffer(buffer); this.chaseAudio.setLoop(true);
            this.chaseAudio.setVolume(0.0); this.chaseAudio.play();
        });
    },

    setProgression: function (progress) {
        const p = Math.max(0, Math.min(1, progress || 0));
        this.speed = this.baseSpeed + (0.35 * p);
        this.searchSpeed = this.baseSearchSpeed + (0.7 * p);
        this.chaseSpeed = this.baseChaseSpeed + (1.3 * p);
        this.visibleRange = 18 + (4 * p);
        this.sprintSenseRange = 25 + (4 * p);
        this.chaseMemoryDuration = 3.5 + (1.0 * p);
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
        this.pathUpdateTimer = 0;
    },

    hearNoise: function (position) {
        if (this.state === 'CHASE') return;
        this.state = 'SEARCH';
        this.target.copy(position);
        this.pathUpdateTimer = 0;
    },

    checkLineOfSight: function (playerX, playerZ, wallsMesh) {
        const origin = new THREE.Vector3(this.x, 2.0, this.z);
        const dest = new THREE.Vector3(playerX, 1.6, playerZ);
        const direction = new THREE.Vector3().subVectors(dest, origin);
        const distanceToPlayer = direction.length();
        direction.normalize();

        const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(this.group.quaternion).normalize();
        if (forward.dot(direction) < 0.1) return false;

        this.raycaster.set(origin, direction);
        const intersects = this.raycaster.intersectObject(wallsMesh);
        if (intersects.length > 0 && intersects[0].distance < distanceToPlayer) return false;

        return true;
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
                const nextNode = curr.path[0];
                return new THREE.Vector3(
                    (nextNode.c * unit) - halfMap + (unit / 2),
                    0,
                    (nextNode.r * unit) - halfMap + (unit / 2)
                );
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
            // ЛОГИКА ХОСТА (ИИ)
            if (allTargets && allTargets.length > 0) {
                let foundAggro = false;
                let closestVisible = null;
                let closestVisibleDist = Infinity;
                let closestSprint = null;
                let closestSprintDist = Infinity;
                for (let t of allTargets) {
                    if (t.isDead) continue;
                    const dist = Math.hypot(t.x - this.x, t.z - this.z);
                    const hasLOS = this.checkLineOfSight(t.x, t.z, wallsMesh);

                    if (hasLOS && dist < this.visibleRange && dist < closestVisibleDist) {
                        closestVisible = t;
                        closestVisibleDist = dist;
                    }

                    if (t.isSprinting && dist < this.sprintSenseRange && dist < closestSprintDist) {
                        closestSprint = t;
                        closestSprintDist = dist;
                    }
                }

                if (closestVisible) {
                    this.state = 'CHASE';
                    this.chaseMemoryTimer = this.chaseMemoryDuration;
                    this.target.set(closestVisible.x, 0, closestVisible.z);
                    this.lastKnownPlayerPos.set(closestVisible.x, 0, closestVisible.z);
                    if (this.audioLoaded) { this.idleAudio.setVolume(0.0); this.chaseAudio.setVolume(1.0); }
                    foundAggro = true;
                } else if (closestSprint && this.state !== 'CHASE') {
                    this.state = 'SEARCH';
                    this.target.set(closestSprint.x, 0, closestSprint.z);
                    this.pathUpdateTimer = 0;
                    this.lastKnownPlayerPos.set(closestSprint.x, 0, closestSprint.z);
                    foundAggro = true;
                }

                if (!foundAggro && this.state === 'CHASE') {
                    this.chaseMemoryTimer -= delta;
                    if (this.chaseMemoryTimer <= 0) {
                        this.state = 'SEARCH';
                        if (this.audioLoaded) { this.idleAudio.setVolume(1.0); this.chaseAudio.setVolume(0.0); }
                        this.target.copy(this.lastKnownPlayerPos);
                    }
                }
            }

            // Передвижение
            this.pathUpdateTimer -= delta;
            if (this.pathUpdateTimer <= 0) {
                this.currentWaypoint = this.getNextWaypoint(this.x, this.z, this.target.x, this.target.z);
                this.pathUpdateTimer = 0.3;
            }

            const dx = this.currentWaypoint.x - this.x;
            const dz = this.currentWaypoint.z - this.z;
            const distToWaypoint = Math.hypot(dx, dz);

            let currentSpeed = this.speed;
            if (this.state === 'CHASE') currentSpeed = this.chaseSpeed;
            else if (this.state === 'SEARCH') currentSpeed = this.searchSpeed;

            if (distToWaypoint > 0.2) {
                const moveX = (dx / distToWaypoint) * currentSpeed * delta;
                const moveZ = (dz / distToWaypoint) * currentSpeed * delta;
                this.x += moveX;
                this.z += moveZ;

                const targetRot = Math.atan2(dx, dz);
                let rotDiff = targetRot - this.group.rotation.y;
                while (rotDiff > Math.PI) rotDiff -= Math.PI * 2;
                while (rotDiff < -Math.PI) rotDiff += Math.PI * 2;
                this.group.rotation.y += rotDiff * 10 * delta;
            } else if (this.state === 'WANDER' || this.state === 'SEARCH') {
                this.pickRandomTarget();
                this.state = 'WANDER';
            }
        }
        // --- УБИЙСТВО ИГРОКА (Локально) ---
        if (localPlayer && !localPlayer.isDead) {
            const distToLocal = Math.hypot(localPlayer.x - this.x, localPlayer.z - this.z);
            if (distToLocal < 1.3) {
                window.Main.handleLocalMonsterKill(1, true);
            }
        }

        // --- АНИМАЦИЯ (для всех) ---
        let currentSpeedForAnim = this.state === 'CHASE' ? this.chaseSpeed : (this.state === 'SEARCH' ? this.searchSpeed : this.speed);
        const animSpeedMulti = this.state === 'CHASE' ? 3.0 : 2.0;
        this.animTime += delta * currentSpeedForAnim * animSpeedMulti;
        const rawSin = Math.sin(this.animTime);
        const jerkySwing = Math.sign(rawSin) * Math.pow(Math.abs(rawSin), 0.3);

        if (this.state === 'CHASE') {
            this.limbs.torso.position.y = 0.6 + Math.abs(jerkySwing) * 0.2;
            this.limbs.torso.rotation.x = 1.3;
            this.limbs.torso.rotation.z = jerkySwing * 0.15;
            this.limbs.neck.rotation.x = -0.8;
            this.limbs.neck.rotation.y = (Math.random() - 0.5) * 0.6;
            this.limbs.armL.rotation.x = jerkySwing * 1.5;
            this.limbs.armR.rotation.x = -jerkySwing * 1.5;
            this.limbs.legL.rotation.x = -jerkySwing * 1.2;
            this.limbs.legR.rotation.x = jerkySwing * 1.2;
        } else {
            this.limbs.torso.position.y = 1.6 + Math.abs(jerkySwing) * 0.1;
            this.limbs.torso.rotation.x = 0.4;
            this.limbs.torso.rotation.z = jerkySwing * 0.05;
            this.limbs.neck.rotation.x = 0.2;
            this.limbs.neck.rotation.y = Math.sin(this.animTime * 0.5) * 0.3;
            this.limbs.armL.rotation.x = jerkySwing * 0.6;
            this.limbs.armR.rotation.x = -jerkySwing * 0.6;
            this.limbs.legL.rotation.x = -0.2 + (-jerkySwing * 0.7);
            this.limbs.legR.rotation.x = -0.2 + (jerkySwing * 0.7);
        }

        const floorH = window.MapGenerator.getCellAtPosition(this.x, this.z).floorHeight;
        this.group.position.set(this.x, floorH, this.z);
    }
};
