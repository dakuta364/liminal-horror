// js/monster3.js
window.Monster3 = {
    group: null,
    segments: [],
    legs: [],
    headGroup: null,

    // Logical position (center of corridor)
    logicalX: 45, logicalZ: -45,
    targetX: 45, targetZ: -45,
    // Visual position (attached to surfaces)
    visualX: 45, visualY: 3, visualZ: -45,
    currentNormal: new THREE.Vector3(0, -1, 0),
    netVisualX: 45, netVisualY: 3, netVisualZ: -45,
    netNormal: new THREE.Vector3(0, -1, 0),
    netRotY: 0,

    state: 'WANDER',
    target: new THREE.Vector3(),

    speed: 1.5,
    searchSpeed: 3.0,
    chaseSpeed: 6.5,

    idleAudio: null,
    searchAudio: null,
    chaseAudio: null,
    audioLoaded: false,
    raycaster: new THREE.Raycaster(),
    isVisible: false,
    memoryTimer: 0,

    pathUpdateTimer: 0,
    currentWaypoint: new THREE.Vector3(),

    currentSurface: 'CEILING',
    surfaceTimer: 0,
    maxSenseRange: 30,
    crouchDetectRange: 8,
    detectRange: 20,
    stalkMemoryDuration: 4.0,
    baseSpeed: 1.5,
    baseSearchSpeed: 3.0,
    baseChaseSpeed: 6.5,

    history: [], // { x, y, z, nx, ny, nz, rotY }

    init: function (scene) {
        this.segments = [];
        this.legs = [];
        this.history = [];
        this.logicalX = 45;
        this.logicalZ = -45;
        this.targetX = 45;
        this.targetZ = -45;
        this.visualX = 45;
        this.visualY = 3;
        this.visualZ = -45;
        this.netVisualX = 45;
        this.netVisualY = 3;
        this.netVisualZ = -45;
        this.currentNormal.set(0, -1, 0);
        this.netNormal.set(0, -1, 0);
        this.netRotY = 0;
        this.state = 'WANDER';
        this.isVisible = false;
        this.pathUpdateTimer = 0;
        this.surfaceTimer = 0;

        this.group = new THREE.Group();

        // Еще темнее (абсолютный уголь с кровавым отблеском)
        const chitinMat = new THREE.MeshStandardMaterial({
            color: 0x010000,
            roughness: 0.9,
            metalness: 0.05,
            emissive: 0x010000,
            flatShading: true
        });
        const fleshMat = new THREE.MeshStandardMaterial({
            color: 0x060000,
            roughness: 0.6,
            emissive: 0x040000
        });
        const eyeMat = new THREE.MeshBasicMaterial({ color: 0xd4fffe }); // Ледяные бледно-голубые глаза

        // --- ГОЛОВА --- (Свисает)
        this.headGroup = new THREE.Group();
        this.group.add(this.headGroup);

        const skullGeo = new THREE.RoundedBoxGeometry(0.5, 0.3, 0.8, 4, 0.1);
        const skull = new THREE.Mesh(skullGeo, chitinMat);
        this.headGroup.add(skull);

        // Множество глаз (как у паука)
        const eyePositions = [
            [-0.15, 0.1, 0.3], [0.15, 0.1, 0.3],
            [-0.25, 0.2, 0.2], [0.25, 0.2, 0.2],
            [-0.1, 0.3, 0.15], [0.1, 0.3, 0.15],
            [-0.3, 0.3, 0.25], [0.3, 0.3, 0.25]
        ];

        eyePositions.forEach(pos => {
            const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), eyeMat);
            eye.position.set(...pos);
            this.headGroup.add(eye);
        });

        // Отвратительные жвала
        const jawGeo = new THREE.ConeGeometry(0.05, 0.4, 4);
        const jawL = new THREE.Mesh(jawGeo, chitinMat);
        jawL.position.set(-0.2, -0.4, 0.3);
        jawL.rotation.x = -0.5;
        this.headGroup.add(jawL);
        const jawR = new THREE.Mesh(jawGeo, chitinMat);
        jawR.position.set(0.2, -0.4, 0.3);
        jawR.rotation.x = -0.5;
        this.headGroup.add(jawR);

        // --- ТЕЛО СКОЛОПЕНДРЫ ---
        const numSegments = 10;
        for (let i = 0; i < numSegments; i++) {
            const segGroup = new THREE.Group();
            const segment = new THREE.Mesh(new THREE.RoundedBoxGeometry(0.6, 0.3, 0.9, 4, 0.1), fleshMat);
            segGroup.add(segment);
            const shell = new THREE.Mesh(new THREE.RoundedBoxGeometry(0.65, 0.35, 1.0, 4, 0.1), chitinMat);
            shell.position.y = 0.1;
            segGroup.add(shell);

            const createSpiderLeg = (side) => {
                const legGroup = new THREE.Group();
                legGroup.position.set(side * 0.3, 0, 0);
                const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.02, 0.8, 5), chitinMat);
                thigh.position.set(side * 0.3, 0.2, 0);
                thigh.rotation.z = side * -Math.PI / 4;
                legGroup.add(thigh);
                const calf = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.9, 4), chitinMat);
                calf.position.set(side * 0.6, 0.1, 0);
                calf.rotation.z = side * Math.PI / 6;
                legGroup.add(calf);
                segGroup.add(legGroup);
                return legGroup;
            };
            const lFoot = createSpiderLeg(-1);
            const rFoot = createSpiderLeg(1);
            this.segments.push(segGroup);
            this.legs.push({ lFoot, rFoot });
            this.group.add(segGroup);
        }

        scene.add(this.group);
        this.target.set(0, 0, 0);
        for (let i = 0; i < 150; i++) {
            this.history.push({ x: this.visualX, y: this.visualY, z: this.visualZ, nx: 0, ny: -1, nz: 0, rotY: 0 });
        }
        this.setupAudio();
    },

    setupAudio: function () {
        if (!window.AudioController || !window.AudioController.listener) return;
        const listener = window.AudioController.listener;
        this.idleAudio = new THREE.PositionalAudio(listener);
        this.searchAudio = new THREE.PositionalAudio(listener);
        this.chaseAudio = new THREE.PositionalAudio(listener);
        this.idleAudio.setDistanceModel('linear'); this.idleAudio.setMaxDistance(15);
        this.searchAudio.setDistanceModel('linear'); this.searchAudio.setMaxDistance(25);
        this.chaseAudio.setDistanceModel('linear'); this.chaseAudio.setMaxDistance(30);
        this.headGroup.add(this.idleAudio); this.headGroup.add(this.searchAudio); this.headGroup.add(this.chaseAudio);

        const loader = new THREE.AudioLoader();
        loader.load('assets/audio/monster3_idle.mp3', (buffer) => {
            this.idleAudio.setBuffer(buffer); this.idleAudio.setLoop(true); this.idleAudio.setVolume(1.0); this.idleAudio.play();
            this.audioLoaded = true;
        });
        loader.load('assets/audio/monster3_search.mp3', (buffer) => {
            this.searchAudio.setBuffer(buffer); this.searchAudio.setLoop(true); this.searchAudio.setVolume(0.0); this.searchAudio.play();
        });
        loader.load('assets/audio/monster3_chase.mp3', (buffer) => {
            this.chaseAudio.setBuffer(buffer); this.chaseAudio.setLoop(true); this.chaseAudio.setVolume(0.0); this.chaseAudio.play();
        });
    },

    setProgression: function (progress) {
        const p = Math.max(0, Math.min(1, progress || 0));
        this.speed = this.baseSpeed + (0.3 * p);
        this.searchSpeed = this.baseSearchSpeed + (0.6 * p);
        this.chaseSpeed = this.baseChaseSpeed + (1.1 * p);
        this.maxSenseRange = 30 + (4 * p);
        this.crouchDetectRange = 8 + (2 * p);
        this.detectRange = 20 + (4 * p);
        this.stalkMemoryDuration = 4.0 + (1.0 * p);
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
        this.target.set((c * unit) - halfMap + (unit / 2), 0, (r * unit) - halfMap + (unit / 2));
        this.state = 'WANDER';
    },

    hearNoise: function (pos) {
        if (this.state !== 'STALK') { this.state = 'SEARCH'; this.target.copy(pos); }
    },

    getNextWaypoint: function (startX, startZ, endX, endZ) {
        const size = window.Config.MAP_SIZE; const unit = window.Config.UNIT_SIZE; const halfMap = (size * unit) / 2;
        let startC = Math.floor((startX + halfMap) / unit);
        let startR = Math.floor((startZ + halfMap) / unit);
        let endC = Math.floor((endX + halfMap) / unit);
        let endR = Math.floor((endZ + halfMap) / unit);
        if (startC === endC && startR === endR) return new THREE.Vector3(endX, 0, endZ);
        let queue = [{ c: startC, r: startR, path: [] }];
        let visited = new Set([`${startC},${startR}`]);
        const dirs = [[0, 1], [1, 0], [0, -1], [-1, 0]];
        while (queue.length > 0) {
            let curr = queue.shift();
            if (curr.c === endC && curr.r === endR) {
                const nextNode = curr.path[0];
                return new THREE.Vector3((nextNode.c * unit) - halfMap + (unit / 2), 0, (nextNode.r * unit) - halfMap + (unit / 2));
            }
            for (let d of dirs) {
                let nc = curr.c + d[0]; let nr = curr.r + d[1];
                if (nc >= 0 && nc < size && nr >= 0 && nr < size && !window.MapGenerator.grid[nc][nr].isWall && !visited.has(`${nc},${nr}`)) {
                    visited.add(`${nc},${nr}`);
                    queue.push({ c: nc, r: nr, path: [...curr.path, { c: nc, r: nr }] });
                }
            }
        }
        return new THREE.Vector3(startX, 0, startZ);
    },

    update: function (delta, localPlayer, wallsMesh, isClient, allTargets) {
        if (!this.group) return;

        if (isClient) {
            if (this.targetX !== undefined) {
                const d = Math.hypot(this.logicalX - this.targetX, this.logicalZ - this.targetZ);
                if (d > 10) { this.logicalX = this.targetX; this.logicalZ = this.targetZ; }
                this.logicalX += (this.targetX - this.logicalX) * delta * 15;
                this.logicalZ += (this.targetZ - this.logicalZ) * delta * 15;
            }
        } else {
            // ЛОГИКА ХОСТА
            if (allTargets && allTargets.length > 0) {
                let foundAggro = false;
                let closestTarget = null;
                let closestTargetDist = Infinity;
                this.isVisible = false;

                for (let t of allTargets) {
                    if (t.isDead) continue;
                    const dist = Math.hypot(this.logicalX - t.x, this.logicalZ - t.z);
                    if (dist > this.maxSenseRange) continue;

                    // Visibility check
                    const monsterEyePos = new THREE.Vector3(this.visualX, this.visualY, this.visualZ).addScaledVector(this.currentNormal, 0.4);
                    const playerEyeY = t.isLocal ? (t.currentFloorH + t.currentCameraHeight) : 1.6;
                    const destVec = new THREE.Vector3(t.x, playerEyeY, t.z);
                    const direction = destVec.clone().sub(monsterEyePos).normalize();
                    const distToT = monsterEyePos.distanceTo(destVec);

                    this.raycaster.set(monsterEyePos, direction);
                    const intersects = this.raycaster.intersectObject(wallsMesh);
                    const hasLOS = intersects.length === 0 || intersects[0].distance > distToT;

                    if (hasLOS) {
                        this.isVisible = true; // Хотя бы один игрок видит/видим монстром
                        let detectRange = t.isCrouching ? this.crouchDetectRange : this.detectRange;
                        if (dist < detectRange && dist < closestTargetDist) {
                            closestTarget = t;
                            closestTargetDist = dist;
                        }
                    }
                }

                if (closestTarget) {
                    this.state = 'STALK';
                    this.memoryTimer = this.stalkMemoryDuration;
                    this.target.set(closestTarget.x, 0, closestTarget.z);
                    foundAggro = true;
                }

                if (!foundAggro && this.state === 'STALK') {
                    this.memoryTimer -= delta;
                    if (this.memoryTimer <= 0) { this.pickRandomTarget(); this.state = 'WANDER'; }
                }

                // Передвижение
                this.pathUpdateTimer -= delta;
                if (this.pathUpdateTimer <= 0) {
                    this.currentWaypoint = this.getNextWaypoint(this.logicalX, this.logicalZ, this.target.x, this.target.z);
                    this.pathUpdateTimer = 0.2;
                }

                const dx = this.currentWaypoint.x - this.logicalX;
                const dz = this.currentWaypoint.z - this.logicalZ;
                const distToW = Math.hypot(dx, dz);
                const curSpd = this.state === 'STALK' ? this.chaseSpeed : this.searchSpeed;

                if (distToW > 0.2) {
                    const ratio = Math.min(1.0, (curSpd * delta) / distToW);
                    this.logicalX += dx * ratio;
                    this.logicalZ += dz * ratio;
                } else if (this.state === 'WANDER') {
                    this.pickRandomTarget();
                }
            }
        }
        if (localPlayer && !localPlayer.isDead) {
            if (this.state === 'STALK' && !localPlayer.keys.alt && Math.hypot(this.logicalX - localPlayer.x, this.logicalZ - localPlayer.z) < 1.0) {
                this.attack(localPlayer);
                return;
            }
        }

        // --- ВИЗУАЛЬНАЯ ЧАСТЬ ---
        const unit = window.Config.UNIT_SIZE; const halfMap = (window.Config.MAP_SIZE * unit) / 2;
        let cellX = Math.floor((this.logicalX + halfMap) / unit);
        let cellZ = Math.floor((this.logicalZ + halfMap) / unit);
        const grid = window.MapGenerator.grid;

        let floorH = (grid[cellX] && grid[cellX][cellZ]) ? grid[cellX][cellZ].floorHeight : 0;
        let tvX = this.logicalX, tvZ = this.logicalZ, tvY = window.Config.WALL_HEIGHT / 2 + floorH / 2;
        let tNx = 0, tNy = -1, tNz = 0;

        if (isClient) {
            tvX = this.netVisualX;
            tvY = this.netVisualY;
            tvZ = this.netVisualZ;
            tNx = this.netNormal.x;
            tNy = this.netNormal.y;
            tNz = this.netNormal.z;
        } else {
            if (this.surfaceTimer <= 0 && cellX >= 0 && cellX < window.Config.MAP_SIZE && cellZ >= 0 && cellZ < window.Config.MAP_SIZE) {
                this.surfaceTimer = 0.5 + Math.random() * 1.5;
                const surfaces = ['CEILING', 'FLOOR', 'CEILING'];
                if (cellZ > 0 && grid[cellX][cellZ - 1].isWall) surfaces.push('WALL_N');
                if (cellZ < window.Config.MAP_SIZE - 1 && grid[cellX][cellZ + 1].isWall) surfaces.push('WALL_S');
                if (cellX > 0 && grid[cellX - 1][cellZ].isWall) surfaces.push('WALL_W');
                if (cellX < window.Config.MAP_SIZE - 1 && grid[cellX + 1][cellZ].isWall) surfaces.push('WALL_E');
                this.currentSurface = surfaces[Math.floor(Math.random() * surfaces.length)];
            }
            this.surfaceTimer -= delta;

            const wOff = unit / 2 - 0.2;
            const centerX = cellX * unit - halfMap + unit / 2;
            const centerZ = cellZ * unit - halfMap + unit / 2;
            switch (this.currentSurface) {
                case 'CEILING': tvY = window.Config.WALL_HEIGHT - 0.2; tNx = 0; tNy = -1; tNz = 0; break;
                case 'FLOOR': tvY = floorH + 0.2; tNx = 0; tNy = 1; tNz = 0; break;
                case 'WALL_N': tvZ = centerZ - wOff; tNx = 0; tNy = 0; tNz = 1; break;
                case 'WALL_S': tvZ = centerZ + wOff; tNx = 0; tNy = 0; tNz = -1; break;
                case 'WALL_W': tvX = centerX - wOff; tNx = 1; tNy = 0; tNz = 0; break;
                case 'WALL_E': tvX = centerX + wOff; tNx = -1; tNy = 0; tNz = 0; break;
            }
        }

        let moved = Math.hypot(tvX - this.visualX, tvZ - this.visualZ) > 0.05 || Math.abs(tvY - this.visualY) > 0.05;
        this.visualX += (tvX - this.visualX) * 25 * delta;
        this.visualY += (tvY - this.visualY) * 25 * delta;
        this.visualZ += (tvZ - this.visualZ) * 25 * delta;
        this.currentNormal.lerp(new THREE.Vector3(tNx, tNy, tNz), 25 * delta).normalize();

        if (moved) {
            const rotY = isClient ? this.netRotY : Math.atan2(tvX - this.visualX, tvZ - this.visualZ);
            this.history.unshift({ x: this.visualX, y: this.visualY, z: this.visualZ, nx: this.currentNormal.x, ny: this.currentNormal.y, nz: this.currentNormal.z, rotY: rotY });
            if (this.history.length > 200) this.history.pop();
        }

        if (this.audioLoaded) {
            const vol = this.state === 'STALK' ? 1.0 : 0.0;
            this.idleAudio.setVolume(1.0 - vol); this.searchAudio.setVolume(vol); if (this.chaseAudio) this.chaseAudio.setVolume(vol);
        }

        if (this.history.length > 0) {
            const h = this.history[0];
            this.headGroup.position.set(h.x, h.y, h.z);
            let dummy = new THREE.Object3D(); dummy.position.set(h.x, h.y, h.z); dummy.up.set(h.nx, h.ny, h.nz);
            dummy.lookAt(h.x + Math.sin(h.rotY), h.y, h.z + Math.cos(h.rotY));
            this.headGroup.quaternion.copy(dummy.quaternion);
            const t = Date.now() * 0.015; this.headGroup.rotateY(Math.sin(t) * 0.2);
            this.headGroup.position.addScaledVector(this.currentNormal, Math.sin(t * 0.5) * 0.1);
        }

        for (let i = 0; i < this.segments.length; i++) {
            let idx = Math.min((i + 1) * 4, this.history.length - 1);
            let p = this.history[idx]; if (!p) continue;
            this.segments[i].position.set(p.x, p.y, p.z);
            let dummy = new THREE.Object3D(); dummy.position.set(p.x, p.y, p.z); dummy.up.set(p.nx, p.ny, p.nz);
            let pPrev = this.history[idx - 1] || p; dummy.lookAt(pPrev.x, pPrev.y, pPrev.z);
            this.segments[i].quaternion.copy(dummy.quaternion);
            let swing = Math.sin(Date.now() * 0.03 - i * 0.5);
            this.legs[i].lFoot.rotation.x = swing * 0.6; this.legs[i].rFoot.rotation.x = -swing * 0.6;
        }
    },

    attack: function (player) {
        player.isDead = true;
        if (window.AudioController && window.AudioController.playJumpscare3) window.AudioController.playJumpscare3();
        document.getElementById('jumpscare-screen').classList.remove('hidden');
        document.getElementById('hud').classList.add('hidden');
        const jsImg = document.getElementById('jumpscare-screen').querySelector('img');
        if (jsImg) jsImg.src = 'assets/ui/jumpscare3.jpg';
        setTimeout(() => {
            document.getElementById('jumpscare-screen').classList.add('hidden');
            location.reload();
        }, 2500);
    }
};
