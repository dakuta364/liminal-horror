// js/player.js
window.Player = {
    camera: null,
    light: null,
    isDead: false,
    x: 0,
    z: 0,
    currentFloorH: 0,

    keys: { w: false, a: false, s: false, d: false, space: false, shift: false, e: false, alt: false },
    moveVector: new THREE.Vector3(),
    direction: new THREE.Vector3(),
    yaw: 0,
    pitch: 0,
    bobTimer: 0,
    currentCameraHeight: window.Config ? window.Config.PLAYER_HEIGHT : 1.8,

    blinkEnergy: window.Config.MAX_BLINK_ENERGY,
    isBlinking: false,

    stamina: window.Config.MAX_STAMINA,
    isExhausted: false,

    hasWon: false,
    cassettesCollected: 0,
    fusesActivated: 0,
    interactionProgress: 0,
    targetObjective: null,
    isGrabbing: false,
    handIdleTimer: 0,

    ui: {
        hand: document.getElementById('player-hand'),
        blinkFill: document.getElementById('blink-bar-fill'),
        staminaContainer: document.getElementById('stamina-meter-container'),
        staminaFill: document.getElementById('stamina-bar-fill'),
        container: document.getElementById('game-container'),
        interactContainer: document.getElementById('interaction-container'),
        interactProgress: document.getElementById('interaction-progress'),
        objectiveCounter: document.getElementById('objective-counter'),
        floatingE: document.getElementById('floating-e')
    },

    init: function (camera, light) {
        this.camera = camera;
        this.light = light;
        this.x = 0;
        this.z = 0;
        this.setupInputs();
    },

    setupInputs: function () {
        document.addEventListener('keydown', (e) => {
            const gameCodes = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'KeyE', 'AltLeft', 'AltRight', 'Space'];
            if (gameCodes.includes(e.code)) e.preventDefault();
            this.handleKey(e.code, true);
        });

        document.addEventListener('keyup', (e) => {
            const gameCodes = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'KeyE', 'AltLeft', 'AltRight', 'Space'];
            if (gameCodes.includes(e.code)) e.preventDefault();
            this.handleKey(e.code, false);
        });

        document.addEventListener('mousemove', (e) => {
            if (document.pointerLockElement === document.body || document.pointerLockElement === this.ui.container.querySelector('canvas')) {
                const sensitivity = 0.002;
                this.yaw -= e.movementX * sensitivity;
                this.pitch -= e.movementY * sensitivity;
                this.pitch = Math.max(-Math.PI / 2 + 0.1, Math.min(Math.PI / 2 - 0.1, this.pitch));
            }
        });

        document.addEventListener('mousedown', (e) => {
            if (window.Main && window.Main.gameStarted && !this.isDead) {
                if (e.target.closest('#start-screen')) return;
                const canvas = this.ui.container.querySelector('canvas');
                if (document.pointerLockElement !== document.body && document.pointerLockElement !== canvas) {
                    if (this._lockCooldown) return;
                    this._lockCooldown = true;
                    setTimeout(() => { this._lockCooldown = false; }, 1200);

                    if (window.Main.renderer && window.Main.renderer.domElement) {
                        try {
                            Promise.resolve(window.Main.renderer.domElement.requestPointerLock()).catch((error) => {
                                console.warn('Pointer lock error:', error);
                            });
                        } catch (error) {
                            console.warn('Pointer lock error:', error);
                        }
                    }
                }
            }
        });
    },

    handleKey: function (code, isPressed) {
        switch (code) {
            case 'KeyW': this.keys.w = isPressed; break;
            case 'KeyA': this.keys.a = isPressed; break;
            case 'KeyS': this.keys.s = isPressed; break;
            case 'KeyD': this.keys.d = isPressed; break;
            case 'ShiftLeft': this.keys.shift = isPressed; break;
            case 'KeyE': this.keys.e = isPressed; break;
            case 'AltLeft':
            case 'AltRight': this.keys.alt = isPressed; break;
            case 'Space':
                this.keys.space = isPressed;
                this.updateBlinkState();
                break;
        }
    },

    updateBlinkState: function () {
        if (this.keys.space) {
            this.isBlinking = true;
            document.body.classList.add('eyes-closed');
        } else {
            this.isBlinking = false;
            document.body.classList.remove('eyes-closed');
        }
    },

    update: function (delta) {
        if (this.isDead || this.hasWon) {
            if (this.ui.hand) this.ui.hand.style.display = 'none';
            return;
        }

        this.handleMovement(delta);
        this.handleBlinking(delta);
        this.handleInteraction(delta);
        this.updateCamera(delta);
        this.updateHand(delta);
        this.checkWinCondition();
    },

    checkWinCondition: function () {
        if (!window.MapGenerator || !window.MapGenerator.exitUnlocked) return;

        const eX = window.MapGenerator.exitPos.x;
        const eZ = window.MapGenerator.exitPos.z;
        const halfMap = (window.Config.MAP_SIZE * window.Config.UNIT_SIZE) / 2;
        const gridX = Math.round((this.x + halfMap) / window.Config.UNIT_SIZE);
        const gridZ = Math.round((this.z + halfMap) / window.Config.UNIT_SIZE);
        if (gridX === eX && gridZ === eZ) {
            this.triggerWin();
        }
    },

    triggerWin: function () {
        if (this.isDead || this.hasWon) return;
        this.hasWon = true;

        if (window.AudioController && window.AudioController.playJoy) {
            window.AudioController.playJoy();
        }
        document.getElementById('win-screen').classList.remove('hidden');
        document.getElementById('hud').classList.add('hidden');
        if (typeof window.startConfetti === 'function') window.startConfetti();
    },

    handleMovement: function (delta) {
        const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();
        const right = new THREE.Vector3(Math.sin(this.yaw - Math.PI / 2), 0, Math.cos(this.yaw - Math.PI / 2)).normalize();

        this.moveVector.set(0, 0, 0);

        if (this.keys.w) this.moveVector.sub(forward);
        if (this.keys.s) this.moveVector.add(forward);
        if (this.keys.a) this.moveVector.add(right);
        if (this.keys.d) this.moveVector.sub(right);

        const isMoving = this.moveVector.lengthSq() > 0;

        if (this.stamina <= 0) this.isExhausted = true;
        if (this.stamina > window.Config.MAX_STAMINA * 0.25) this.isExhausted = false;

        const isSprinting = this.keys.shift && isMoving && !this.isExhausted;

        if (isSprinting) {
            this.stamina -= window.Config.STAMINA_DRAIN_RATE * delta;
            if (this.stamina < 0) this.stamina = 0;
        } else {
            this.stamina += window.Config.STAMINA_REGEN_RATE * delta;
            if (this.stamina > window.Config.MAX_STAMINA) this.stamina = window.Config.MAX_STAMINA;
        }

        if (this.stamina < window.Config.MAX_STAMINA) {
            this.ui.staminaContainer.classList.add('visible');
            this.ui.staminaFill.style.background = this.isExhausted ? '#c0392b' : '#bbb';
        } else {
            this.ui.staminaContainer.classList.remove('visible');
        }
        this.ui.staminaFill.style.width = `${(this.stamina / window.Config.MAX_STAMINA) * 100}%`;

        if (this.isDead) return;

        if (isMoving) {
            this.moveVector.normalize();

            let currentSpeed = isSprinting ? window.Config.SPRINT_SPEED : window.Config.PLAYER_SPEED;
            if (this.keys.alt) currentSpeed *= 0.5;

            const moveStep = currentSpeed * delta;
            const padX = this.moveVector.x * 0.5;
            const padZ = this.moveVector.z * 0.5;

            const nextX = this.x + this.moveVector.x * moveStep;
            const nextZ = this.z + this.moveVector.z * moveStep;

            const cellX = window.MapGenerator.getCellAtPosition(nextX + padX, this.z);
            if (!cellX.isWall) this.x = nextX;

            const cellZ = window.MapGenerator.getCellAtPosition(this.x, nextZ + padZ);
            if (!cellZ.isWall) this.z = nextZ;

            const bobSpeed = isSprinting ? 15 : 10;
            this.bobTimer += delta * bobSpeed;
        } else {
            this.bobTimer = 0;
        }

        const currentCell = window.MapGenerator.getCellAtPosition(this.x, this.z);
        this.currentFloorH += (currentCell.floorHeight - this.currentFloorH) * 10 * delta;
    },

    handleInteraction: function (delta) {
        if (this.isDead) return;

        let closestObj = null;
        let minDistance = 3.0;
        const playerForward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();

        const checkObj = (obj) => {
            if (obj.userData.type === 'fuse' && obj.userData.activated) return; // Skip already activated

            const dist = Math.hypot(obj.position.x - this.x, obj.position.z - this.z);
            if (dist < minDistance) {
                const dirToObj = new THREE.Vector3(
                    obj.position.x - this.x,
                    obj.position.y - this.camera.position.y,
                    obj.position.z - this.z
                ).normalize();
                if (playerForward.dot(dirToObj) > 0.6) {
                    if (obj.userData.type === 'fuse' && this.cassettesCollected < window.Config.TOTAL_CASSETTES) return;
                    closestObj = obj;
                    minDistance = dist;
                }
            }
        };

        if (window.MapGenerator.cassettes) window.MapGenerator.cassettes.forEach(checkObj);
        if (window.MapGenerator.fuses) window.MapGenerator.fuses.forEach(checkObj);

        if (closestObj) {
            this.targetObjective = closestObj;

            const vector = new THREE.Vector3();
            closestObj.getWorldPosition(vector);
            vector.project(this.camera);

            const screenX = (vector.x * 0.5 + 0.5) * window.innerWidth;
            const screenY = (vector.y * -0.5 + 0.5) * window.innerHeight;

            this.ui.floatingE.style.left = `${screenX}px`;
            this.ui.floatingE.style.top = `${screenY - 40}px`;
            this.ui.floatingE.classList.remove('hidden');

            if (this.keys.e) {
                this.ui.interactContainer.classList.add('active');
                this.interactionProgress += delta;
                this.ui.interactProgress.style.width = `${(this.interactionProgress / window.Config.INTERACTION_TIME) * 100}%`;

                if (this.interactionProgress >= window.Config.INTERACTION_TIME) {
                    this.interactObjective(closestObj);
                }
            } else {
                this.ui.interactContainer.classList.remove('active');
                this.interactionProgress = 0;
                this.ui.interactProgress.style.width = '0%';
            }
        } else {
            this.targetObjective = null;
            this.ui.floatingE.classList.add('hidden');
            this.ui.interactContainer.classList.remove('active');
            this.interactionProgress = 0;
            this.ui.interactProgress.style.width = '0%';
        }
    },

    interactObjective: function (obj) {
        if (obj.userData.type === 'cassette') {
            window.Main.scene.remove(obj);
            window.MapGenerator.cassettes = window.MapGenerator.cassettes.filter(c => c !== obj);
            this.cassettesCollected++;

            if (window.AudioController && window.AudioController.playCassetteGrab) {
                window.AudioController.playCassetteGrab();
            }

            if (this.cassettesCollected >= window.Config.TOTAL_CASSETTES) {
                this.ui.objectiveCounter.innerText = `Предохранители: ${this.fusesActivated} / ${window.Config.TOTAL_FUSES}`;
            } else {
                this.ui.objectiveCounter.innerText = `Кассеты: ${this.cassettesCollected} / ${window.Config.TOTAL_CASSETTES}`;
            }

            if (window.Monster1) window.Monster1.hearNoise(obj.position.clone());
            if (window.Monster2) window.Monster2.hearNoise(obj.position.clone());

        } else if (obj.userData.type === 'fuse') {
            obj.userData.activated = true;
            if (obj.userData.indicatorMat) {
                obj.userData.indicatorMat.color.setHex(0x00ff00); // Green
            }
            this.fusesActivated++;

            if (window.AudioController && window.AudioController.playFuseActivate) {
                window.AudioController.playFuseActivate(this.fusesActivated >= window.Config.TOTAL_FUSES);
            }

            this.ui.objectiveCounter.innerText = `Предохранители: ${this.fusesActivated} / ${window.Config.TOTAL_FUSES}`;

            if (this.fusesActivated >= window.Config.TOTAL_FUSES) {
                this.ui.objectiveCounter.innerText = `Выход открыт!`;
                this.ui.objectiveCounter.classList.add('completed');
                if (window.MapGenerator && window.MapGenerator.unlockExit) {
                    window.MapGenerator.unlockExit();
                }
            }

            if (window.Monster1) window.Monster1.hearNoise(obj.position.clone());
            if (window.Monster2) window.Monster2.hearNoise(obj.position.clone());
        }

        this.interactionProgress = 0;
        this.keys.e = false;
        this.ui.interactContainer.classList.remove('active');
        this.ui.floatingE.classList.add('hidden');
    },

    handleBlinking: function (delta) {
        if (this.isBlinking) {
            this.blinkEnergy += window.Config.BLINK_REGEN_RATE * delta;
            if (this.blinkEnergy > window.Config.MAX_BLINK_ENERGY) this.blinkEnergy = window.Config.MAX_BLINK_ENERGY;
        } else {
            this.blinkEnergy -= window.Config.BLINK_DRAIN_RATE * delta;
            if (this.blinkEnergy <= 0) {
                this.blinkEnergy = 0;
                this.forceBlink();
            }
        }

        const percentage = (this.blinkEnergy / window.Config.MAX_BLINK_ENERGY) * 100;
        this.ui.blinkFill.style.width = `${percentage}%`;
        this.ui.blinkFill.style.backgroundColor = percentage < 25 ? '#cc0000' : '#ffffff';
    },

    forceBlink: function () {
        this.isBlinking = true;
        document.body.classList.add('eyes-closed');
        this.blinkEnergy = window.Config.MAX_BLINK_ENERGY * 0.2;
        setTimeout(() => {
            if (!this.keys.space) {
                this.isBlinking = false;
                document.body.classList.remove('eyes-closed');
            }
        }, 400);
    },

    updateCamera: function (delta) {
        this.camera.position.x = this.x;
        this.camera.position.z = this.z;

        const bobOffset = Math.sin(this.bobTimer) * 0.08;
        const targetHeight = this.keys.alt ? (window.Config.PLAYER_HEIGHT * 0.4) : window.Config.PLAYER_HEIGHT;

        this.currentCameraHeight += (targetHeight - this.currentCameraHeight) * 10 * delta;
        this.camera.position.y = this.currentCameraHeight + this.currentFloorH + (this.moveVector.lengthSq() > 0 ? bobOffset : 0);

        const euler = new THREE.Euler(0, 0, 0, 'YXZ');
        euler.x = this.pitch;
        euler.y = this.yaw;
        this.camera.quaternion.setFromEuler(euler);

        if (this.light) {
            this.light.position.copy(this.camera.position);
        }
    },

    updateHand: function (delta) {
        if (!this.ui.hand) return;

        this.handIdleTimer += delta;

        let isMoving = this.moveVector.lengthSq() > 0;
        let isSprinting = this.keys.shift && isMoving && !this.isExhausted;
        let isCrouching = this.keys.alt;
        let isInteracting = this.interactionProgress > 0;
        let fear = window.AudioController ? (window.AudioController.fearLevel || 0) : 0;
        let exhaustFactor = 1.0 - (this.stamina / window.Config.MAX_STAMINA);

        let targetX = 0;
        let targetY = 0;
        let targetRotate = 0;
        let shakeX = 0;
        let shakeY = 0;

        if (isMoving) {
            let bobAmplitudeY = isSprinting ? 25 : 12;
            let bobAmplitudeX = isSprinting ? 15 : 8;
            targetY += Math.sin(this.bobTimer) * bobAmplitudeY;
            targetX += Math.cos(this.bobTimer / 2) * bobAmplitudeX;
        } else {
            targetY += Math.sin(this.handIdleTimer * 2) * 4;
            targetX += Math.cos(this.handIdleTimer * 1.5) * 2;
        }

        if (isCrouching) {
            targetY += 40;
            targetRotate -= 5;
        }

        if (exhaustFactor > 0.5) {
            targetY += (exhaustFactor - 0.5) * 60;
        }

        if (isInteracting) {
            let progressRatio = this.interactionProgress / window.Config.INTERACTION_TIME;
            targetY -= 60 + (progressRatio * 40);
            targetX -= 50 + (progressRatio * 30);
            targetRotate -= 15;
            shakeX += (Math.random() - 0.5) * progressRatio * 6;
            shakeY += (Math.random() - 0.5) * progressRatio * 6;
        }

        if (fear > 0.2) {
            let panicIntensity = (fear - 0.2) * 40;
            shakeX += (Math.random() - 0.5) * panicIntensity;
            shakeY += (Math.random() - 0.5) * panicIntensity;
            targetRotate += (Math.random() - 0.5) * panicIntensity * 0.3;
            targetY += fear * 25;
            targetX += fear * 15;
        }

        let finalX = targetX + shakeX;
        let finalY = Math.max(-100, targetY + shakeY); // Ограничим сильный подъем вверх

        this.ui.hand.style.transform = `translate(${finalX}px, ${finalY}px) rotate(${targetRotate}deg)`;
    }
};
