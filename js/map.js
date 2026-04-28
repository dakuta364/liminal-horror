// js/map.js
window.MapGenerator = {
    grid: [], size: 0, unit: 0,
    meshes: { walls: null, floors: null, ceilings: null },

    exitPos: { x: -1, z: -1 },
    exitMesh: null,
    exitUnlocked: false,
    noiseMaterial: null,
    wallMaterial: null,
    floorMaterial: null,
    ceilingMaterial: null,
    baseWallColor: new THREE.Color(0x141414),
    baseFloorColor: new THREE.Color(0x141414),
    baseCeilingColor: new THREE.Color(0x141414),

    cassettes: [],
    fuses: [],

    generate: function (scene) {
        this.size = window.Config.MAP_SIZE;
        this.unit = window.Config.UNIT_SIZE;
        const height = window.Config.WALL_HEIGHT;

        const textureLoader = new THREE.TextureLoader();
        const wallMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9, map: textureLoader.load('assets/textures/wall_1.png') });
        const floorMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.8, map: textureLoader.load('assets/textures/floor_1.png') });
        const ceilMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 1.0, map: textureLoader.load('assets/textures/ceiling_1.png') });
        this.wallMaterial = wallMat;
        this.floorMaterial = floorMat;
        this.ceilingMaterial = ceilMat;

        this.noiseMaterial = new THREE.ShaderMaterial({
            uniforms: { time: { value: 0 } },
            vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
            fragmentShader: `
                uniform float time;
                varying vec2 vUv;
                float random(vec2 st) { return fract(sin(dot(st.xy, vec2(12.9898,78.233))) * 43758.5453123); }
                void main() {
                    float noise = random(vUv * time * 20.0);
                    gl_FragColor = vec4(vec3(noise), 1.0);
                }
            `
        });

        const wallGeo = new THREE.BoxGeometry(this.unit, height + 4, this.unit);
        const floorGeo = new THREE.BoxGeometry(this.unit, 4, this.unit);
        const ceilGeo = new THREE.PlaneGeometry(this.unit, this.unit);
        ceilGeo.rotateX(Math.PI / 2);

        this.buildGrid();

        // Выбираем секретную стену из крайних клеток (кроме углов)
        let possibleExits = [];
        for (let x = 1; x < this.size - 1; x++) {
            possibleExits.push({ x, z: 0 });
            possibleExits.push({ x, z: this.size - 1 });
        }
        for (let z = 1; z < this.size - 1; z++) {
            possibleExits.push({ x: 0, z });
            possibleExits.push({ x: this.size - 1, z });
        }
        const ext = possibleExits[Math.floor(Math.random() * possibleExits.length)];
        this.exitPos = { x: ext.x, z: ext.z };

        let wallCount = 0, floorCount = 0, ceilCount = 0;
        for (let x = 0; x < this.size; x++) {
            for (let z = 0; z < this.size; z++) {
                if (x === this.exitPos.x && z === this.exitPos.z) continue; // Обрабатываем отдельно
                if (this.grid[x][z].isWall) wallCount++;
                else { floorCount++; ceilCount++; }
            }
        }

        this.meshes.walls = new THREE.InstancedMesh(wallGeo, wallMat, wallCount);
        this.meshes.floors = new THREE.InstancedMesh(floorGeo, floorMat, floorCount);
        this.meshes.ceilings = new THREE.InstancedMesh(ceilGeo, ceilMat, ceilCount);

        let wIdx = 0, fIdx = 0, cIdx = 0;
        const dummy = new THREE.Object3D();

        for (let x = 0; x < this.size; x++) {
            for (let z = 0; z < this.size; z++) {
                const cell = this.grid[x][z];
                const posX = x * this.unit - (this.size * this.unit) / 2;
                const posZ = z * this.unit - (this.size * this.unit) / 2;

                if (x === this.exitPos.x && z === this.exitPos.z) {
                    // Создаём отдельный меш для секретной двери
                    this.exitMesh = new THREE.Mesh(wallGeo, wallMat);
                    this.exitMesh.position.set(posX, (height + 4) / 2 + cell.floorHeight - 2, posZ);
                    scene.add(this.exitMesh);
                    continue;
                }

                if (cell.isWall) {
                    dummy.position.set(posX, (height + 4) / 2 + cell.floorHeight - 2, posZ);
                    dummy.updateMatrix();
                    this.meshes.walls.setMatrixAt(wIdx++, dummy.matrix);
                } else {
                    dummy.position.set(posX, cell.floorHeight - 2, posZ);
                    dummy.updateMatrix();
                    this.meshes.floors.setMatrixAt(fIdx++, dummy.matrix);

                    dummy.position.set(posX, height, posZ);
                    dummy.updateMatrix();
                    this.meshes.ceilings.setMatrixAt(cIdx++, dummy.matrix);
                }
            }
        }

        scene.add(this.meshes.walls);
        scene.add(this.meshes.floors);
        scene.add(this.meshes.ceilings);
        this.setEnvironmentBrightness(window.Config.START_BRIGHTNESS_MULTIPLIER || 1.0);

        // --- ГЕНЕРАЦИЯ ЦЕЛЕЙ ---
        this.generateObjectives(scene);
    },

    setEnvironmentBrightness: function (brightness) {
        const level = Math.max(0.2, brightness || 1.0);

        if (this.wallMaterial) {
            this.wallMaterial.color.copy(this.baseWallColor).multiplyScalar(level);
        }
        if (this.floorMaterial) {
            this.floorMaterial.color.copy(this.baseFloorColor).multiplyScalar(level);
        }
        if (this.ceilingMaterial) {
            this.ceilingMaterial.color.copy(this.baseCeilingColor).multiplyScalar(level);
        }
        if (this.exitMesh && this.exitMesh.material && this.exitMesh.material.color && !this.exitUnlocked) {
            this.exitMesh.material.color.copy(this.baseWallColor).multiplyScalar(level);
        }
    },

    unlockExit: function () {
        this.exitUnlocked = true;
        if (this.exitMesh && this.noiseMaterial) {
            this.exitMesh.material = this.noiseMaterial;
        }
    },

    generateObjectives: function (scene) {
        this.cassettes = [];
        this.fuses = [];
        let cassettesPlaced = 0;
        let fusesPlaced = 0;

        const cassetteMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 });
        const reelMat = new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.5 });
        const cassetteGeo = new THREE.BoxGeometry(0.5, 0.1, 0.3);
        const reelGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.11, 16);
        reelGeo.rotateX(Math.PI / 2);

        const fuseBoxMat = new THREE.MeshStandardMaterial({ color: 0x4a4a4a, roughness: 0.8 });
        const indicatorMat = new THREE.MeshBasicMaterial({ color: 0xff0000 }); // изначально красная лампочка
        const fuseBoxGeo = new THREE.BoxGeometry(0.4, 0.6, 0.1);
        const indicatorGeo = new THREE.BoxGeometry(0.1, 0.1, 0.12);

        const sectors = [
            { minX: 0, maxX: 0.4, minZ: 0, maxZ: 0.4 },
            { minX: 0.6, maxX: 1.0, minZ: 0, maxZ: 0.4 },
            { minX: 0.3, maxX: 0.7, minZ: 0.3, maxZ: 0.7 },
            { minX: 0, maxX: 0.4, minZ: 0.6, maxZ: 1.0 },
            { minX: 0.6, maxX: 1.0, minZ: 0.6, maxZ: 1.0 }
        ];

        while (cassettesPlaced < window.Config.TOTAL_CASSETTES) {
            let sector = sectors[cassettesPlaced % sectors.length];
            let x = Math.floor((sector.minX + Math.random() * (sector.maxX - sector.minX)) * this.size);
            let z = Math.floor((sector.minZ + Math.random() * (sector.maxZ - sector.minZ)) * this.size);
            let cell = this.grid[x][z];

            let isSpawn = (x > this.size / 2 - 3 && x < this.size / 2 + 3 && z > this.size / 2 - 3 && z < this.size / 2 + 3);

            if (!cell.isWall && !isSpawn) {
                const group = new THREE.Group();
                const body = new THREE.Mesh(cassetteGeo, cassetteMat);
                group.add(body);
                const reel1 = new THREE.Mesh(reelGeo, reelMat);
                reel1.position.set(-0.12, 0, 0);
                group.add(reel1);
                const reel2 = new THREE.Mesh(reelGeo, reelMat);
                reel2.position.set(0.12, 0, 0);
                group.add(reel2);

                const worldX = x * this.unit - (this.size * this.unit) / 2;
                const worldZ = z * this.unit - (this.size * this.unit) / 2;

                group.position.set(worldX, cell.floorHeight + 0.05, worldZ);
                group.rotation.y = Math.random() * Math.PI * 2;

                group.userData.type = 'cassette';
                group.userData.id = cassettesPlaced;
                scene.add(group);
                this.cassettes.push(group);
                cassettesPlaced++;
            }
        }

        while (fusesPlaced < window.Config.TOTAL_FUSES) {
            let x = Math.floor(1 + Math.random() * (this.size - 2));
            let z = Math.floor(1 + Math.random() * (this.size - 2));
            let cell = this.grid[x][z];
            let isSpawn = (x > this.size / 2 - 3 && x < this.size / 2 + 3 && z > this.size / 2 - 3 && z < this.size / 2 + 3);

            if (!cell.isWall && !isSpawn) {
                let wallDir = null;
                if (this.grid[x + 1][z].isWall) wallDir = { dx: 1, dz: 0, rot: -Math.PI / 2 };
                else if (this.grid[x - 1][z].isWall) wallDir = { dx: -1, dz: 0, rot: Math.PI / 2 };
                else if (this.grid[x][z + 1].isWall) wallDir = { dx: 0, dz: 1, rot: Math.PI };
                else if (this.grid[x][z - 1].isWall) wallDir = { dx: 0, dz: -1, rot: 0 };

                if (wallDir) {
                    const group = new THREE.Group();
                    const box = new THREE.Mesh(fuseBoxGeo, fuseBoxMat);
                    group.add(box);
                    const indicatorMatClone = indicatorMat.clone();
                    const indicator = new THREE.Mesh(indicatorGeo, indicatorMatClone);
                    indicator.position.set(0, 0.15, 0);
                    group.add(indicator);

                    const worldX = x * this.unit - (this.size * this.unit) / 2 + wallDir.dx * (this.unit / 2 - 0.05);
                    const worldZ = z * this.unit - (this.size * this.unit) / 2 + wallDir.dz * (this.unit / 2 - 0.05);

                    group.position.set(worldX, cell.floorHeight + 1.5, worldZ);
                    group.rotation.y = wallDir.rot;

                    group.userData.type = 'fuse';
                    group.userData.id = fusesPlaced;
                    group.userData.activated = false;
                    group.userData.indicatorMat = indicatorMatClone;
                    scene.add(group);
                    this.fuses.push(group);
                    fusesPlaced++;
                }
            }
        }
    },

    buildGrid: function () {
        for (let x = 0; x < this.size; x++) {
            this.grid[x] = [];
            for (let z = 0; z < this.size; z++) {
                let isBorder = (x === 0 || x === this.size - 1 || z === 0 || z === this.size - 1);
                let isWall = isBorder || (Math.random() < 0.15 && !isBorder);

                let floorH = 0;
                let noise = Math.sin(x * 0.5) + Math.cos(z * 0.5);

                if (!isWall) {
                    if (noise > 1.2) floorH = 0.5;
                    else if (noise > 0.8) floorH = 0.25;
                    else if (noise < -1.4) floorH = -0.5;
                    else if (noise < -1.0) floorH = -0.25;
                }

                let isCenter = (x > this.size / 2 - 2 && x < this.size / 2 + 2 && z > this.size / 2 - 2 && z < this.size / 2 + 2);
                if (isCenter) { isWall = false; floorH = 0; }

                this.grid[x][z] = { isWall: isWall, floorHeight: floorH };
            }
        }
    },

    getCellAtPosition: function (xPos, zPos) {
        const halfMap = (this.size * this.unit) / 2;
        const gridX = Math.round((xPos + halfMap) / this.unit);
        const gridZ = Math.round((zPos + halfMap) / this.unit);

        if (gridX >= 0 && gridX < this.size && gridZ >= 0 && gridZ < this.size) {
            let cell = this.grid[gridX][gridZ];
            // Игнорируем стену выхода, если она разблокирована (чтобы пройти сквозь)
            if (this.exitUnlocked && gridX === this.exitPos.x && gridZ === this.exitPos.z) {
                return { isWall: false, floorHeight: cell.floorHeight };
            }
            return cell;
        }
        return { isWall: true, floorHeight: 0 };
    }
};
