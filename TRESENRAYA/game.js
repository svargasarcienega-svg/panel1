// --- Configuración de Firebase ---
const firebaseConfig = {
    apiKey: "AIzaSyDjSsmrOT7huC-HBZIiM3FkrjBBkw-TVGQ",
    authDomain: "proyecto-3-en-raya.firebaseapp.com",
    projectId: "proyecto-3-en-raya",
    storageBucket: "proyecto-3-en-raya.appspot.com",
    messagingSenderId: "252069733137",
    appId: "1:252069733137:web:b8b96d435700e1c49962b0"
};
// Inicializar Firebase
firebase.initializeApp(firebaseConfig);
// Variables globales
window.auth = firebase.auth();
window.db = firebase.firestore();
window.firebase = firebase;
window.currentUser = null;
// Variables del juego
let gameBoard = ['', '', '', '', '', '', '', '', ''];
let currentPlayer = 'X';
let gameActive = true;
let gameMode = 'cpu';
let difficulty = 'medium';
let playerSymbol = 'X';
let cpuSymbol = 'O';

// Clase principal del juego
class GameManager {
    constructor() {
        this.initialized = false;
        this.eventListeners = new Map();
        this.currentRoomId = null;
        this.isHost = false;
        this.playerRole = null;
        this.roomRef = null;
        this.playerJoinedNotified = false;
        this.chatRef = null;
        this.movesRef = null;
        this.gameHistoryRef = null;
        this.init();
    }

    init() {
        if (this.initialized) return;
        console.log('🎮 Inicializando GameManager...');
        window.auth.onAuthStateChanged((user) => {
            if (user) {
                console.log("✅ Usuario autenticado:", user.uid);
                window.currentUser = user;
                this.loadPlayerData(user, true);
                this.subscribeToPlayerData(user);
            } else {
                console.log("❌ Ningún usuario autenticado");
                window.currentUser = null;
                this.showScreen('registration-screen');
            }
        });
        this.setupEventListeners();
        this.checkForRoomParameter();
        this.initialized = true;
        console.log('✅ GameManager inicializado correctamente');
    }

    removeEventListener(element, event, key) {
        if (this.eventListeners.has(key)) {
            const oldHandler = this.eventListeners.get(key);
            element.removeEventListener(event, oldHandler);
        }
    }

    addEventListener(element, event, handler, key) {
        if (!element) return;
        this.removeEventListener(element, event, key);
        element.addEventListener(event, handler);
        this.eventListeners.set(key, handler);
    }

    setupEventListeners() {
        // Navegación entre pantallas
        this.addEventListener(
            document.getElementById('show-login'),
            'click',
            (e) => {
                e.preventDefault();
                this.showScreen('login-screen');
            },
            'show-login'
        );
        this.addEventListener(
            document.getElementById('show-registration'),
            'click',
            (e) => {
                e.preventDefault();
                this.showScreen('registration-screen');
            },
            'show-registration'
        );

        // Botones "Volver al Panel"
        const panelButtons = ['go-to-panel', 'go-to-panel-login', 'go-to-panel-catalog', 'back-to-panel', 'close-leaderboard'];
        panelButtons.forEach(id => {
            this.addEventListener(
                document.getElementById(id),
                'click',
                () => {
                    if (window.currentUser) {
                        this.showScreen('catalog');
                    } else {
                        this.showScreen('registration-screen');
                    }
                },
                id
            );
        });

        // ✅ ELIMINADO: listener de #launch-game (ya no existe)

        // ✅ Configuración del juego: SOLO el formulario
        this.addEventListener(
            document.getElementById('setup-form'),
            'submit',
            (e) => {
                e.preventDefault();
                this.startGame(e);
            },
            'setup-form'
        );

        // Mostrar/ocultar opciones según el modo
        document.querySelectorAll('input[name="mode"]').forEach((radio, index) => {
            this.addEventListener(
                radio,
                'change',
                (e) => {
                    const difficultyGroup = document.getElementById('difficulty-group');
                    const onlineGroup = document.getElementById('online-group');
                    if (e.target.value === 'cpu') {
                        difficultyGroup.style.display = 'block';
                        onlineGroup.style.display = 'none';
                    } else if (e.target.value === 'online') {
                        difficultyGroup.style.display = 'none';
                        onlineGroup.style.display = 'block';
                    } else {
                        difficultyGroup.style.display = 'none';
                        onlineGroup.style.display = 'none';
                    }
                },
                `mode-radio-${index}`
            );
        });

        // Funcionalidad para juego en línea
        this.setupOnlineGameListeners();
        // Configurar chat
        this.setupChatListeners();
        // Botón de tabla de líderes
        this.addEventListener(
            document.getElementById('leaderboard-btn'),
            'click',
            () => {
                this.showScreen('leaderboard-screen');
                this.loadLeaderboard();
            },
            'leaderboard-btn'
        );
        // Cerrar sesión
        this.addEventListener(
            document.getElementById('logout-btn'),
            'click',
            async () => {
                try {
                    await window.auth.signOut();
                    alert("Sesión cerrada.");
                    this.showScreen('registration-screen');
                } catch (error) {
                    console.error("Error al cerrar sesión:", error);
                    alert("Error al cerrar sesión.");
                }
            },
            'logout-btn'
        );
        // Botón volver del juego
        this.addEventListener(
            document.getElementById('back'),
            'click',
            () => {
                this.cleanupOnlineGame();
                window.location.href = 'catalog.html';
            },
            'back'
        );
        // Registro y login
        this.addEventListener(
            document.getElementById('player-registration-form'),
            'submit',
            async (e) => {
                e.preventDefault();
                await this.handleRegistration(e);
            },
            'registration-form'
        );
        this.addEventListener(
            document.getElementById('player-login-form'),
            'submit',
            async (e) => {
                e.preventDefault();
                await this.handleLogin(e);
            },
            'login-form'
        );
        // Controles del juego
        this.addEventListener(
            document.getElementById('reset'),
            'click',
            () => this.resetGame(),
            'reset'
        );
        this.addEventListener(
            document.getElementById('home'),
            'click',
            () => {
                this.cleanupOnlineGame();
                if (window.currentUser) {
                    this.loadPlayerData(window.currentUser, false);
                }
                window.location.href = 'catalog.html';
            },
            'home'
        );
    }

    showScreen(screenId) {
        const screens = ['registration-screen', 'login-screen', 'catalog', 'game-area', 'leaderboard-screen'];
        screens.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.hidden = true;
        });
        const targetEl = document.getElementById(screenId);
        if (targetEl) {
            targetEl.hidden = false;
        }
    }

    async loadPlayerData(user, shouldSwitchScreen = false) {
        try {
            const doc = await window.db.collection("players").doc(user.uid).get();
            if (doc.exists) {
                const data = doc.data();
                const welcomeEl = document.getElementById('welcome-player');
                const gamesPlayedEl = document.getElementById('games-played');
                const gamesWonEl = document.getElementById('games-won');
                const winPercentageEl = document.getElementById('win-percentage');
                if (welcomeEl) welcomeEl.textContent = data.name || "Jugador";
                if (gamesPlayedEl) gamesPlayedEl.textContent = data.gamesPlayed || 0;
                if (gamesWonEl) gamesWonEl.textContent = data.gamesWon || 0;
                const winPercentage = data.gamesPlayed > 0 ? Math.round((data.gamesWon / data.gamesPlayed) * 100) : 0;
                if (winPercentageEl) winPercentageEl.textContent = winPercentage + '%';
                if (shouldSwitchScreen) {
                    this.showScreen('catalog');
                }
            } else {
                console.log("Documento del jugador no encontrado");
                if (shouldSwitchScreen) this.showScreen('registration-screen');
            }
        } catch (error) {
            console.error("Error al cargar datos:", error);
            this.showScreen('registration-screen');
        }
    }

    subscribeToPlayerData(user) {
        window.db.collection("players").doc(user.uid).onSnapshot((doc) => {
            if (doc.exists) {
                this.loadPlayerData(user, false);
            }
        });
    }

    startGame(e) {
        const formData = new FormData(e.target);
        playerSymbol = formData.get('symbol') || 'X';
        cpuSymbol = playerSymbol === 'X' ? 'O' : 'X';
        gameMode = formData.get('mode') || 'cpu';
        difficulty = document.getElementById('difficulty').value || 'medium';

        if (gameMode === 'online') {
            const onlineAction = formData.get('online-action');
            if (onlineAction === 'create') {
                this.createOnlineRoom();
            } else if (onlineAction === 'join') {
                const roomId = document.getElementById('room-id').value.trim();
                if (roomId.length === 6) {
                    this.joinOnlineRoom(roomId);
                } else {
                    alert('Por favor ingresa un ID de sala válido de 6 caracteres.');
                    return;
                }
            }
        } else {
            this.startLocalGame();
        }
    }

    startLocalGame() {
        if (gameMode === '2p') {
            currentPlayer = 'X';
        } else {
            currentPlayer = playerSymbol;
        }
        gameBoard = ['', '', '', '', '', '', '', '', ''];
        gameActive = true;
        document.getElementById('setup-screen').hidden = true;
        document.getElementById('game-tres-en-raya').hidden = false;
        this.hideChat();
        this.initializeGameBoard();
        this.updateBoard();
        this.updateStatus();
        this.showGameStartMessage();
    }

    showGameStartMessage() {
        let message = '';
        if (gameMode === 'cpu') {
            const playerName = document.getElementById('player-name')?.value || 'Jugador';
            message = `¡${playerName} empieza primero con ${playerSymbol}!`;
        } else if (gameMode === '2p') {
            const playerName = document.getElementById('player-name')?.value || 'Jugador 1';
            message = `¡${playerName} empieza primero con X! El segundo jugador será O.`;
        } else if (gameMode === 'online') {
            message = `¡El juego ha comenzado! ${this.isHost ? 'Eres el anfitrión' : 'Eres el invitado'}.`;
        }
        if (message) {
            alert(message);
        }
    }

    createOnlineRoom() {
        const roomId = this.generateRoomId();
        if (!roomId) {
            alert('Error: No se pudo generar el ID de la sala.');
            return;
        }
        const roomData = {
            board: ['', '', '', '', '', '', '', '', ''],
            turn: 'X',
            player1: window.currentUser.uid,
            player2: null,
            player1Symbol: 'X',
            player2Symbol: 'O',
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            status: 'waiting'
        };
        window.db.collection("rooms").doc(roomId).set(roomData)
            .then(() => {
                console.log(`✅ Sala creada: ${roomId}`);
                this.currentRoomId = roomId;
                this.isHost = true;
                this.playerRole = 'host';
                this.roomRef = window.db.collection("rooms").doc(roomId);
                const shareLink = `${window.location.origin}${window.location.pathname}?room=${roomId}`;
                document.getElementById('room-link').value = shareLink;
                this.listenToRoom();
                this.startOnlineGame(roomId, 'host');
            })
            .catch(error => {
                console.error("❌ Error al crear sala:", error);
                alert("Error al crear la sala. Por favor, intenta nuevamente.");
            });
    }

    joinOnlineRoom(roomId) {
        window.db.collection("rooms").doc(roomId).get()
            .then(doc => {
                if (!doc.exists) {
                    alert('La sala no existe.');
                    return;
                }
                const data = doc.data();
                if (data.status !== 'waiting') {
                    alert('La sala ya está en juego.');
                    return;
                }
                if (data.player2) {
                    alert('La sala ya tiene 2 jugadores.');
                    return;
                }
                window.db.collection("rooms").doc(roomId).update({
                    player2: window.currentUser.uid,
                    status: 'playing'
                })
                .then(() => {
                    console.log(`✅ Unido a sala: ${roomId}`);
                    this.currentRoomId = roomId;
                    this.isHost = false;
                    this.playerRole = 'guest';
                    this.roomRef = window.db.collection("rooms").doc(roomId);
                    this.listenToRoom();
                    this.loadRoomState(data);
                    this.startOnlineGame(roomId, 'guest');
                })
                .catch(error => {
                    console.error("❌ Error al unirse a sala:", error);
                    alert("Error al unirse a la sala. Por favor, intenta nuevamente.");
                });
            })
            .catch(error => {
                console.error("❌ Error al obtener sala:", error);
                alert("Error al obtener la sala. Por favor, verifica el ID e intenta nuevamente.");
            });
    }

    listenToRoom() {
        if (!this.roomRef) return;
        this.roomRef.onSnapshot((doc) => {
            if (!doc.exists) {
                console.log("❌ La sala ya no existe");
                this.showScreen('catalog');
                return;
            }
            const data = doc.data();
            this.loadRoomState(data);
        }, (error) => {
            console.error("❌ Error al escuchar sala:", error);
        });
    }

    loadRoomState(data) {
        if (!data) return;
        if (data.player2 && !this.playerJoinedNotified) {
            this.addChatMessage('system', `¡Jugador se unió a la sala ${this.currentRoomId}!`);
            this.playerJoinedNotified = true;
            if (this.isHost && this.currentGameHistoryId) {
                this.gameHistoryRef.doc(this.currentGameHistoryId).update({
                    player2: data.player2
                });
            }
        }
        if (data.status === 'finished') {
            gameActive = false;
            this.addChatMessage('system', 'La partida ha terminado');
            return;
        }
        gameBoard = data.board || ['', '', '', '', '', '', '', '', ''];
        currentPlayer = data.turn || 'X';
        if (this.isHost) {
            playerSymbol = data.player1Symbol || 'X';
            cpuSymbol = data.player2Symbol || 'O';
        } else {
            playerSymbol = data.player2Symbol || 'O';
            cpuSymbol = data.player1Symbol || 'X';
        }
        gameActive = data.status === 'playing';
        this.updateBoard();
        this.updateStatus();
        const isMyTurn = (this.playerRole === 'host' && currentPlayer === 'X') || 
                         (this.playerRole === 'guest' && currentPlayer === 'O');
        if (!isMyTurn && gameActive) {
            this.addChatMessage('system', 'Es turno del otro jugador...');
        }
    }

    startOnlineGame(roomId, role) {
        this.initializeGameBoard();
        this.updateBoard();
        this.updateStatus();
        this.showChat();
        this.initializeChat();
        this.initializeOnlineChat(roomId);
        this.initializeGameHistory(roomId);
        this.addChatMessage('system', `Sala ${roomId} - ${role === 'host' ? 'Anfitrión' : 'Invitado'}`);
        this.showRoomInfo(roomId, role);
        this.showGameStartMessage();
    }

    initializeGameBoard() {
        const cells = document.querySelectorAll('.cell');
        cells.forEach((cell, index) => {
            this.removeEventListener(cell, 'click', `cell-${index}`);
            this.addEventListener(
                cell,
                'click',
                () => this.handleCellClick(index),
                `cell-${index}`
            );
        });
    }

    handleCellClick(index) {
        if (gameBoard[index] !== '' || !gameActive) return;
        if (gameMode === 'online') {
            const isMyTurn = (this.playerRole === 'host' && currentPlayer === 'X') || 
                              (this.playerRole === 'guest' && currentPlayer === 'O');
            if (!isMyTurn) {
                alert("No es tu turno.");
                return;
            }
        } else if (gameMode === 'cpu') {
            if (currentPlayer !== playerSymbol) {
                alert("No es tu turno.");
                return;
            }
        }
        if (gameMode === 'online') {
            this.saveMove(index, currentPlayer);
        }
        gameBoard[index] = currentPlayer;
        this.updateBoard();
        if (this.checkWinner()) {
            const isWin = currentPlayer === playerSymbol;
            document.getElementById('status').textContent = `¡${currentPlayer} gana!`;
            gameActive = false;
            this.updateStats(isWin ? 'win' : 'lose');
            if (gameMode === 'online') {
                this.saveGameResult(currentPlayer, 'win');
                this.roomRef.update({
                    board: gameBoard,
                    turn: currentPlayer,
                    status: 'finished'
                });
            }
            setTimeout(() => {
                const statusEl = document.getElementById('status');
                if (statusEl) {
                    statusEl.textContent = `¡${currentPlayer} gana! Estadísticas actualizadas.`;
                }
            }, 1000);
            return;
        }
        if (gameBoard.every(cell => cell !== '')) {
            document.getElementById('status').textContent = '¡Empate!';
            gameActive = false;
            this.updateStats('draw');
            if (gameMode === 'online') {
                this.saveGameResult('tie', 'draw');
                this.roomRef.update({
                    board: gameBoard,
                    turn: currentPlayer,
                    status: 'finished'
                });
            }
            setTimeout(() => {
                const statusEl = document.getElementById('status');
                if (statusEl) {
                    statusEl.textContent = '¡Empate! Estadísticas actualizadas.';
                }
            }, 1000);
            return;
        }
        currentPlayer = currentPlayer === 'X' ? 'O' : 'X';
        this.updateStatus();
        if (gameMode === 'online' && this.roomRef) {
            this.roomRef.update({
                board: gameBoard,
                turn: currentPlayer
            });
        }
        if (gameMode === 'cpu' && currentPlayer === cpuSymbol) {
            setTimeout(() => {
                this.cpuMove();
            }, 500);
        }
    }

    cpuMove() {
        if (!gameActive) return;
        let move;
        switch (difficulty) {
            case 'easy':
                move = this.getRandomMove();
                break;
            case 'medium':
                move = Math.random() < 0.7 ? this.getBestMove() : this.getRandomMove();
                break;
            case 'hard':
                move = this.getBestMove();
                break;
        }
        if (move !== -1) {
            this.handleCellClick(move);
        }
    }

    getRandomMove() {
        const availableMoves = gameBoard.map((cell, index) => cell === '' ? index : null).filter(val => val !== null);
        return availableMoves.length > 0 ? availableMoves[Math.floor(Math.random() * availableMoves.length)] : -1;
    }

    getBestMove() {
        let bestScore = -Infinity;
        let bestMove = -1;
        for (let i = 0; i < 9; i++) {
            if (gameBoard[i] === '') {
                gameBoard[i] = cpuSymbol;
                let score = this.minimax(gameBoard, 0, false);
                gameBoard[i] = '';
                if (score > bestScore) {
                    bestScore = score;
                    bestMove = i;
                }
            }
        }
        return bestMove;
    }

    minimax(board, depth, isMaximizing) {
        let result = this.checkWinnerForMinimax();
        if (result !== null) {
            return result === cpuSymbol ? 1 : result === playerSymbol ? -1 : 0;
        }
        if (isMaximizing) {
            let bestScore = -Infinity;
            for (let i = 0; i < 9; i++) {
                if (board[i] === '') {
                    board[i] = cpuSymbol;
                    let score = this.minimax(board, depth + 1, false);
                    board[i] = '';
                    bestScore = Math.max(score, bestScore);
                }
            }
            return bestScore;
        } else {
            let bestScore = Infinity;
            for (let i = 0; i < 9; i++) {
                if (board[i] === '') {
                    board[i] = playerSymbol;
                    let score = this.minimax(board, depth + 1, true);
                    board[i] = '';
                    bestScore = Math.min(score, bestScore);
                }
            }
            return bestScore;
        }
    }

    checkWinner() {
        const winPatterns = [
            [0, 1, 2], [3, 4, 5], [6, 7, 8],
            [0, 3, 6], [1, 4, 7], [2, 5, 8],
            [0, 4, 8], [2, 4, 6]
        ];
        return winPatterns.some(pattern => {
            const [a, b, c] = pattern;
            return gameBoard[a] && gameBoard[a] === gameBoard[b] && gameBoard[a] === gameBoard[c];
        });
    }

    checkWinnerForMinimax() {
        const winPatterns = [
            [0, 1, 2], [3, 4, 5], [6, 7, 8],
            [0, 3, 6], [1, 4, 7], [2, 5, 8],
            [0, 4, 8], [2, 4, 6]
        ];
        for (let pattern of winPatterns) {
            const [a, b, c] = pattern;
            if (gameBoard[a] && gameBoard[a] === gameBoard[b] && gameBoard[a] === gameBoard[c]) {
                return gameBoard[a];
            }
        }
        return gameBoard.every(cell => cell !== '') ? 'tie' : null;
    }

    updateBoard() {
        const cells = document.querySelectorAll('.cell');
        cells.forEach((cell, index) => {
            cell.textContent = gameBoard[index];
            cell.style.color = gameBoard[index] === 'X' ? '#e74c3c' : '#3498db';
        });
    }

    updateStatus() {
        const statusEl = document.getElementById('status');
        if (statusEl) {
            statusEl.textContent = `Turno de ${currentPlayer}`;
        }
    }

    resetGame() {
        if (gameMode === 'online' && this.currentRoomId && this.roomRef) {
            const resetData = {
                board: ['', '', '', '', '', '', '', '', ''],
                turn: 'X',
                status: 'playing'
            };
            this.roomRef.update(resetData)
                .then(() => {
                    console.log('✅ Juego reiniciado en línea');
                    this.addChatMessage('system', 'El juego ha sido reiniciado');
                })
                .catch(error => {
                    console.error('❌ Error al reiniciar juego en línea:', error);
                    alert('Error al reiniciar el juego. Intenta nuevamente.');
                });
        } else {
            gameBoard = ['', '', '', '', '', '', '', '', ''];
            currentPlayer = playerSymbol;
            gameActive = true;
            this.updateBoard();
            this.updateStatus();
        }
    }

    async updateStats(result) {
        if (!window.currentUser) return;
        try {
            const playerRef = window.db.collection("players").doc(window.currentUser.uid);
            const doc = await playerRef.get();
            if (doc.exists) {
                const data = doc.data();
                const newGamesPlayed = (data.gamesPlayed || 0) + 1;
                const newGamesWon = result === 'win' ? (data.gamesWon || 0) + 1 : (data.gamesWon || 0);
                const newWinPercentage = Math.round((newGamesWon / newGamesPlayed) * 100);
                await playerRef.update({
                    gamesPlayed: newGamesPlayed,
                    gamesWon: newGamesWon,
                    winPercentage: newWinPercentage
                });
                this.updateStatsUI(newGamesPlayed, newGamesWon, newWinPercentage);
                console.log(`Estadísticas actualizadas: ${newGamesPlayed} partidas, ${newGamesWon} victorias, ${newWinPercentage}%`);
            }
        } catch (error) {
            console.error("Error al actualizar estadísticas:", error);
        }
    }

    updateStatsUI(gamesPlayed, gamesWon, winPercentage) {
        const gamesPlayedEl = document.getElementById('games-played');
        const gamesWonEl = document.getElementById('games-won');
        const winPercentageEl = document.getElementById('win-percentage');
        if (gamesPlayedEl) gamesPlayedEl.textContent = gamesPlayed;
        if (gamesWonEl) gamesWonEl.textContent = gamesWon;
        if (winPercentageEl) winPercentageEl.textContent = winPercentage + '%';
        const gamesLost = gamesPlayed - gamesWon;
        const gamesDraw = 0;
        const statsEl = document.getElementById('stats');
        if (statsEl) {
            statsEl.textContent = `Estadísticas: ${gamesWon}V | ${gamesDraw}E | ${gamesLost}D`;
        }
    }

    async handleRegistration(e) {
        const name = document.getElementById('player-name-reg').value.trim();
        const email = document.getElementById('player-email').value.trim();
        const password = document.getElementById('player-password').value;
        if (!name || !email || !password) {
            alert("Por favor completa todos los campos.");
            return;
        }
        try {
            const userCredential = await window.auth.createUserWithEmailAndPassword(email, password);
            const user = userCredential.user;
            await window.db.collection("players").doc(user.uid).set({
                name: name,
                email: email,
                gamesPlayed: 0,
                gamesWon: 0,
                winPercentage: 0,
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            });
            alert("✅ Registro exitoso. ¡Bienvenido!");
        } catch (error) {
            console.error("Error en registro:", error);
            let msg = "Error: ";
            if (error.code === 'auth/email-already-in-use') {
                msg += "El correo ya está registrado.";
            } else if (error.code === 'auth/invalid-email') {
                msg += "Correo inválido.";
            } else if (error.code === 'auth/weak-password') {
                msg += "La contraseña debe tener al menos 6 caracteres.";
            } else {
                msg += error.message;
            }
            alert(msg);
        }
    }

    async handleLogin(e) {
        const email = document.getElementById('login-email').value.trim();
        const password = document.getElementById('login-password').value;
        if (!email || !password) {
            alert("Por favor completa todos los campos.");
            return;
        }
        try {
            await window.auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
            await window.auth.signInWithEmailAndPassword(email, password);
        } catch (error) {
            console.error("Error en login:", error);
            let msg = "Error: ";
            if (error.code === 'auth/wrong-password' || error.code === 'auth/user-not-found') {
                msg += "Correo o contraseña incorrectos.";
            } else if (error.code === 'auth/invalid-email') {
                msg += "Correo inválido.";
            } else {
                msg += error.message;
            }
            alert(msg);
        }
    }

    async loadLeaderboard() {
        const list = document.getElementById('leaderboard-list');
        if (!list) return;
        list.innerHTML = '<p>Cargando...</p>';
        try {
            const snapshot = await window.db.collection("players")
                .orderBy("gamesWon", "desc")
                .limit(10)
                .get();
            list.innerHTML = '';
            let rank = 1;
            snapshot.forEach(doc => {
                const data = doc.data();
                const item = document.createElement('div');
                item.innerHTML = `
                    <div style="display: flex; justify-content: space-between; padding: 10px; border-bottom: 1px solid #eee;">
                        <span><strong>${rank}.</strong> ${data.name}</span>
                        <span>${data.gamesWon} victorias</span>
                    </div>
                `;
                list.appendChild(item);
                rank++;
            });
            if (rank === 1) {
                list.innerHTML = '<p>No hay jugadores registrados aún.</p>';
            }
        } catch (error) {
            console.error("Error al cargar leaderboard:", error);
            list.innerHTML = '<p>Error al cargar la tabla de líderes.</p>';
        }
    }

    setupOnlineGameListeners() {
        document.querySelectorAll('input[name="online-action"]').forEach((radio, index) => {
            this.addEventListener(
                radio,
                'change',
                (e) => {
                    const roomIdGroup = document.getElementById('room-id-group');
                    const roomInfoGroup = document.getElementById('room-info-group');
                    if (e.target.value === 'create') {
                        roomIdGroup.style.display = 'none';
                        roomInfoGroup.style.display = 'block';
                        this.generateRoomId();
                    } else {
                        roomIdGroup.style.display = 'block';
                        roomInfoGroup.style.display = 'none';
                    }
                },
                `online-action-${index}`
            );
        });
        this.addEventListener(
            document.getElementById('generate-room-id'),
            'click',
            () => this.generateRoomId(),
            'generate-room-id'
        );
        this.addEventListener(
            document.getElementById('copy-room-id'),
            'click',
            () => this.copyToClipboard(document.getElementById('display-room-id').textContent),
            'copy-room-id'
        );
        this.addEventListener(
            document.getElementById('copy-room-link'),
            'click',
            () => this.copyToClipboard(document.getElementById('room-link').value),
            'copy-room-link'
        );
    }

    // ✅ CORREGIDO: ahora devuelve el ID
    generateRoomId() {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        let roomId = '';
        for (let i = 0; i < 6; i++) {
            roomId += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        const displayElement = document.getElementById('display-room-id');
        const linkElement = document.getElementById('room-link');
        if (displayElement) {
            displayElement.textContent = roomId;
        }
        if (linkElement) {
            const currentUrl = `${window.location.origin}${window.location.pathname}`;
            linkElement.value = `${currentUrl}?room=${roomId}`;
        }
        return roomId; // ✅ ¡ESSENCIAL!
    }

    async copyToClipboard(text) {
        try {
            await navigator.clipboard.writeText(text);
            alert('¡Copiado al portapapeles!');
        } catch (err) {
            const textArea = document.createElement('textarea');
            textArea.value = text;
            document.body.appendChild(textArea);
            textArea.select();
            document.execCommand('copy');
            document.body.removeChild(textArea);
            alert('¡Copiado al portapapeles!');
        }
    }

    checkForRoomParameter() {
        const urlParams = new URLSearchParams(window.location.search);
        const roomId = urlParams.get('room');
        if (roomId) {
            const joinRadio = document.querySelector('input[name="online-action"][value="join"]');
            const createRadio = document.querySelector('input[name="online-action"][value="create"]');
            const onlineMode = document.querySelector('input[name="mode"][value="online"]');
            if (joinRadio && createRadio && onlineMode) {
                onlineMode.checked = true;
                joinRadio.checked = true;
                createRadio.checked = false;
                const difficultyGroup = document.getElementById('difficulty-group');
                const onlineGroup = document.getElementById('online-group');
                const roomIdGroup = document.getElementById('room-id-group');
                const roomInfoGroup = document.getElementById('room-info-group');
                if (difficultyGroup) difficultyGroup.style.display = 'none';
                if (onlineGroup) onlineGroup.style.display = 'block';
                if (roomIdGroup) roomIdGroup.style.display = 'block';
                if (roomInfoGroup) roomInfoGroup.style.display = 'none';
                const roomIdInput = document.getElementById('room-id');
                if (roomIdInput) {
                    roomIdInput.value = roomId;
                }
            }
        }
    }

    setupChatListeners() {
        this.addEventListener(
            document.getElementById('toggle-chat-btn'),
            'click',
            () => this.toggleChat(),
            'toggle-chat-btn'
        );
        this.addEventListener(
            document.getElementById('toggle-chat'),
            'click',
            () => this.collapseChat(),
            'toggle-chat'
        );
        this.addEventListener(
            document.getElementById('send-message'),
            'click',
            () => this.sendMessage(),
            'send-message'
        );
        this.addEventListener(
            document.getElementById('chat-input'),
            'keypress',
            (e) => {
                if (e.key === 'Enter') {
                    this.sendMessage();
                }
            },
            'chat-input-enter'
        );
    }

    showChat() {
        const chatContainer = document.getElementById('chat-container');
        const toggleChatBtn = document.getElementById('toggle-chat-btn');
        if (chatContainer) chatContainer.style.display = 'block';
        if (toggleChatBtn) toggleChatBtn.style.display = 'inline-block';
    }

    hideChat() {
        const chatContainer = document.getElementById('chat-container');
        const toggleChatBtn = document.getElementById('toggle-chat-btn');
        if (chatContainer) chatContainer.style.display = 'none';
        if (toggleChatBtn) toggleChatBtn.style.display = 'none';
    }

    toggleChat() {
        const chatContainer = document.getElementById('chat-container');
        if (chatContainer) {
            chatContainer.style.display = chatContainer.style.display === 'none' ? 'block' : 'none';
        }
    }

    collapseChat() {
        const chatContainer = document.getElementById('chat-container');
        if (chatContainer) {
            chatContainer.classList.toggle('collapsed');
        }
    }

    initializeChat() {
        const chatMessages = document.getElementById('chat-messages');
        if (chatMessages) {
            chatMessages.innerHTML = '<div class="chat-message system"><span class="message-time">00:00</span><span class="message-text">¡Bienvenido al chat! Puedes comunicarte con tu oponente aquí.</span></div>';
        }
    }

    initializeOnlineChat(roomId) {
        if (!roomId) return;
        this.chatRef = window.db.collection('rooms').doc(roomId).collection('messages');
        this.loadPreviousMessages(roomId);
        this.chatRef.orderBy('timestamp', 'asc').onSnapshot((snapshot) => {
            snapshot.docChanges().forEach((change) => {
                if (change.type === 'added') {
                    const data = change.doc.data();
                    const isOwnMessage = data.senderId === window.currentUser.uid;
                    this.addChatMessage(
                        isOwnMessage ? 'own' : 'other', 
                        data.message, 
                        data.sender
                    );
                }
            });
        }, (error) => {
            console.error('Error al escuchar mensajes:', error);
        });
    }

    loadPreviousMessages(roomId) {
        if (!roomId) return;
        this.chatRef.orderBy('timestamp', 'asc').limit(50).get().then((snapshot) => {
            snapshot.forEach((doc) => {
                const data = doc.data();
                const isOwnMessage = data.senderId === window.currentUser.uid;
                if (!isOwnMessage) {
                    this.addChatMessage('other', data.message, data.sender);
                }
            });
        }).catch(error => {
            console.error('Error al cargar mensajes anteriores:', error);
        });
    }

    showRoomInfo(roomId, role) {
        const roomInfoEl = document.getElementById('room-info');
        if (roomInfoEl) {
            roomInfoEl.innerHTML = `
                <div class="room-info">
                    <h3>Información de la Sala</h3>
                    <p><strong>ID de Sala:</strong> ${roomId}</p>
                    <p><strong>Tu rol:</strong> ${role === 'host' ? 'Anfitrión (X)' : 'Invitado (O)'}</p>
                    <p><strong>Estado:</strong> ${this.playerRole === 'host' ? 'Esperando jugador...' : 'Conectado'}</p>
                </div>
            `;
        }
    }

    initializeGameHistory(roomId) {
        if (!roomId) return;
        this.movesRef = window.db.collection('rooms').doc(roomId).collection('moves');
        this.gameHistoryRef = window.db.collection('rooms').doc(roomId).collection('gameHistory');
        if (this.isHost) {
            this.gameHistoryRef.add({
                gameId: roomId,
                startTime: firebase.firestore.FieldValue.serverTimestamp(),
                player1: window.currentUser.uid,
                player2: null,
                status: 'playing',
                moves: []
            }).then(docRef => {
                this.currentGameHistoryId = docRef.id;
                console.log('✅ Historial de juego inicializado:', docRef.id);
            }).catch(error => {
                console.error('❌ Error al inicializar historial:', error);
            });
        } else {
            this.findExistingGameHistory(roomId);
        }
    }

    findExistingGameHistory(roomId) {
        this.gameHistoryRef.where('gameId', '==', roomId)
            .where('status', '==', 'playing')
            .limit(1)
            .get()
            .then(snapshot => {
                if (!snapshot.empty) {
                    const doc = snapshot.docs[0];
                    this.currentGameHistoryId = doc.id;
                    this.gameHistoryRef.doc(doc.id).update({
                        player2: window.currentUser.uid
                    });
                    console.log('✅ Historial de juego encontrado:', doc.id);
                } else {
                    console.log('⚠️ No se encontró historial existente');
                }
            })
            .catch(error => {
                console.error('❌ Error al buscar historial:', error);
            });
    }

    saveMove(cellIndex, player) {
        if (!this.movesRef || !this.currentGameHistoryId) {
            console.log('⚠️ Movimiento no guardado: historial no inicializado');
            if (!this.isHost) {
                this.findExistingGameHistory(this.currentRoomId);
            }
            return;
        }
        const moveData = {
            cellIndex: cellIndex,
            player: player,
            playerId: window.currentUser.uid,
            playerName: window.currentUser.displayName || 'Jugador',
            timestamp: firebase.firestore.FieldValue.serverTimestamp(),
            moveNumber: gameBoard.filter(cell => cell !== '').length + 1,
            gameHistoryId: this.currentGameHistoryId
        };
        this.movesRef.add(moveData).then(() => {
            console.log(`✅ Movimiento guardado: ${player} en celda ${cellIndex}`);
            this.addChatMessage('system', `${moveData.playerName} jugó ${player} en la posición ${cellIndex + 1}`);
        }).catch(error => {
            console.error('❌ Error al guardar movimiento:', error);
        });
    }

    saveGameResult(winner, result) {
        if (!this.gameHistoryRef || !this.currentGameHistoryId) return;
        const gameResult = {
            winner: winner,
            result: result,
            endTime: firebase.firestore.FieldValue.serverTimestamp(),
            finalBoard: [...gameBoard],
            totalMoves: gameBoard.filter(cell => cell !== '').length
        };
        this.gameHistoryRef.doc(this.currentGameHistoryId).update(gameResult).then(() => {
            console.log('✅ Resultado del juego guardado:', result);
            let resultMessage = '';
            if (result === 'win') {
                resultMessage = `¡${winner} ha ganado la partida!`;
            } else if (result === 'draw') {
                resultMessage = '¡La partida terminó en empate!';
            }
            if (resultMessage) {
                this.addChatMessage('system', resultMessage);
            }
        }).catch(error => {
            console.error('❌ Error al guardar resultado:', error);
        });
    }

    cleanupOnlineGame() {
        if (this.roomRef) {
            if (this.isHost && gameActive) {
                this.roomRef.delete().catch(error => {
                    console.error('Error al eliminar sala:', error);
                });
            }
            this.roomRef = null;
        }
        this.chatRef = null;
        this.movesRef = null;
        this.gameHistoryRef = null;
        this.currentRoomId = null;
        this.isHost = false;
        this.playerRole = null;
        this.playerJoinedNotified = false;
        this.currentGameHistoryId = null;
        console.log('✅ Juego en línea limpiado');
    }

    sendMessage() {
        const chatInput = document.getElementById('chat-input');
        if (!chatInput) return;
        const message = chatInput.value.trim();
        if (!message) return;
        chatInput.value = '';
        if (gameMode === 'online' && this.chatRef) {
            const playerName = window.currentUser?.displayName || 'Jugador';
            const messageData = {
                message: message,
                sender: playerName,
                senderId: window.currentUser.uid,
                timestamp: firebase.firestore.FieldValue.serverTimestamp(),
                roomId: this.currentRoomId,
                gameStatus: gameActive ? 'playing' : 'finished',
                moveNumber: gameBoard.filter(cell => cell !== '').length
            };
            this.chatRef.add(messageData).then(() => {
                console.log('✅ Mensaje guardado en Firebase');
            }).catch(error => {
                console.error('Error al enviar mensaje:', error);
                this.addChatMessage('system', 'Error al enviar mensaje');
            });
        } else {
            this.addChatMessage('own', message);
        }
    }

    addChatMessage(type, text, sender = null) {
        const chatMessages = document.getElementById('chat-messages');
        if (!chatMessages) return;
        const messageDiv = document.createElement('div');
        messageDiv.className = `chat-message ${type}`;
        const time = new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
        const senderText = sender ? `<span class="message-sender">${sender}:</span>` : '';
        messageDiv.innerHTML = `
            <span class="message-time">${time}</span>
            ${senderText}
            <span class="message-text">${text}</span>
        `;
        chatMessages.appendChild(messageDiv);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }
}

window.showScreen = function(screenId) {
    if (window.gameManager) {
        window.gameManager.showScreen(screenId);
    }
};

document.addEventListener('DOMContentLoaded', () => {
    console.log('🎮 Inicializando aplicación...');
    try {
        window.gameManager = new GameManager();
        console.log('✅ Aplicación inicializada correctamente');
    } catch (error) {
        console.error('❌ Error al inicializar la aplicación:', error);
        alert('Error al iniciar la aplicación. Revisa la consola para más detalles.');
    }
});