(() => {
  "use strict";

  const game = new Chess();
  const boardElement = document.getElementById("board");
  const moveListElement = document.getElementById("move-list");
  const historyEmptyElement = document.getElementById("history-empty");
  const moveCountElement = document.getElementById("move-count");
  const turnStatusElement = document.getElementById("turn-status");
  const turnCardElement = document.getElementById("turn-card");
  const turnPieceElement = document.getElementById("turn-piece");
  const undoButton = document.getElementById("undo-move");
  const promotionDialog = document.getElementById("promotion-dialog");
  const promotionOptionsElement = document.getElementById("promotion-options");
  const importDialog = document.getElementById("import-dialog");
  const importForm = document.getElementById("import-form");
  const importStatus = document.getElementById("import-status");
  const importSummary = document.getElementById("import-summary");
  const styleSummary = document.getElementById("style-summary");
  const startImportButton = document.getElementById("start-import");
  const openImportButton = document.getElementById("open-import");
  const aiModeButton = document.getElementById("toggle-ai");
  const modeButtonText = document.getElementById("mode-button-text");
  const gameModeLabel = document.getElementById("game-mode-label");
  const pieceNames = { q: "queen", r: "rook", b: "bishop", n: "knight" };
  const promotionPieces = ["q", "r", "b", "n"];
  const styleUsername = "king_freeblade";
  const aiColor = "b";
  const pieceValues = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  const initialFen = new Chess().fen();

  let flipped = false;
  let aiMode = false;
  let aiThinking = false;
  let aiTimer = null;
  let aiError = "";
  let styleModel = { positions: new Map(), targets: new Map(), games: 0, moves: 0 };
  let styleModelPromise = Promise.resolve(styleModel);
  let selectedSquare = null;
  let legalMoves = [];
  let lastMove = null;
  let importController = null;

  function boardSquares() {
    const ranks = flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
    const files = flipped ? ["h", "g", "f", "e", "d", "c", "b", "a"] : ["a", "b", "c", "d", "e", "f", "g", "h"];
    return ranks.flatMap((rank) => files.map((file) => `${file}${rank}`));
  }

  function renderBoard() {
    const squares = boardSquares();
    const board = game.board();
    const positions = new Map();
    board.forEach((row, rowIndex) => {
      row.forEach((piece, fileIndex) => {
        if (piece) positions.set(`${"abcdefgh"[fileIndex]}${8 - rowIndex}`, piece);
      });
    });

    aiModeButton.addEventListener("click", () => {
      if (aiTimer) clearTimeout(aiTimer);
      aiTimer = null;
      aiThinking = false;
      aiError = "";
      aiMode = !aiMode;
      game.reset();
      selectedSquare = null;
      legalMoves = [];
      lastMove = null;
      modeButtonText.textContent = aiMode ? "Play local two-player" : "Play vs King_Freeblade";
      gameModeLabel.textContent = aiMode ? "VS KING_FREEBLADE · STYLE AI" : "LOCAL · TWO PLAYERS";
      aiModeButton.setAttribute("aria-pressed", String(aiMode));
      render();
    });

    boardElement.replaceChildren();
    squares.forEach((square, index) => {
      const fileIndex = "abcdefgh".indexOf(square[0]);
      const rank = Number(square[1]);
      const isLight = (fileIndex + rank) % 2 === 0;
      const piece = positions.get(square);
      const button = document.createElement("button");
      button.type = "button";
      button.className = `square ${isLight ? "light" : "dark"}`;
      button.dataset.square = square;
      button.setAttribute("role", "gridcell");

      if (square === selectedSquare) button.classList.add("selected");
      if (lastMove && (square === lastMove.from || square === lastMove.to)) button.classList.add("last-move");
      if (piece) {
        const pieceElement = document.createElement("span");
        pieceElement.className = `piece piece-icon ${piece.color === "w" ? "white-piece" : "black-piece"} piece-${piece.type}`;
        button.append(pieceElement);
      }

      const possibleMove = legalMoves.find((move) => move.to === square);
      if (possibleMove) {
        const marker = document.createElement("span");
        marker.className = piece ? "capture-ring" : "move-dot";
        marker.setAttribute("aria-hidden", "true");
        button.append(marker);
      }

      if (index >= 56) {
        const coordinate = document.createElement("span");
        coordinate.className = "coordinate file-coordinate";
        coordinate.textContent = square[0];
        button.append(coordinate);
      }
      if (index % 8 === 0) {
        const coordinate = document.createElement("span");
        coordinate.className = "coordinate rank-coordinate";
        coordinate.textContent = square[1];
        button.append(coordinate);
      }

      button.setAttribute("aria-label", `${square}${piece ? `, ${piece.color === "w" ? "white" : "black"} ${piece.type}` : ""}${possibleMove ? ", legal move" : ""}`);
      button.addEventListener("click", () => handleSquareClick(square));
      boardElement.append(button);
    });
  }

  function handleSquareClick(square) {
    if (game.game_over() || aiThinking || (aiMode && game.turn() === aiColor)) return;

    const piece = game.get(square);
    if (selectedSquare && legalMoves.some((move) => move.to === square)) {
      const candidates = legalMoves.filter((move) => move.to === square);
      if (candidates.some((move) => move.promotion)) {
        showPromotionDialog(selectedSquare, square);
      } else {
        makeMove(selectedSquare, square);
      }
      return;
    }

    if (piece && piece.color === game.turn()) {
      selectedSquare = square;
      legalMoves = game.moves({ square, verbose: true });
    } else {
      selectedSquare = null;
      legalMoves = [];
    }
    renderBoard();
  }

  function makeMove(from, to, promotion) {
    const move = game.move({ from, to, promotion: promotion || "q" });
    if (!move) return;
    lastMove = { from: move.from, to: move.to };
    selectedSquare = null;
    legalMoves = [];
    render();
    queueAIMove();
  }

  function showPromotionDialog(from, to) {
    const color = game.turn();
    promotionDialog.dataset.color = color;
    promotionOptionsElement.replaceChildren();
    promotionPieces.forEach((type) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "promotion-choice";
      button.setAttribute("aria-label", `Promote to ${pieceNames[type]}`);
      button.append(createPieceIcon(color, type, "promotion-piece"));
      button.addEventListener("click", () => {
        promotionDialog.close();
        makeMove(from, to, type);
      });
      promotionOptionsElement.append(button);
    });
    promotionDialog.showModal();
  }

  function createPieceIcon(color, type, extraClass) {
    const icon = document.createElement("span");
    icon.className = `piece-icon ${color === "w" ? "white-piece" : "black-piece"} piece-${type} ${extraClass}`;
    icon.setAttribute("aria-hidden", "true");
    return icon;
  }

  function normalizeChessComUsername(value) {
    let username = value.trim();
    if (/^https?:\/\//i.test(username)) {
      const profile = new URL(username);
      if (profile.hostname !== "www.chess.com" && profile.hostname !== "chess.com") {
        throw new Error("Enter a Chess.com profile URL or username.");
      }
      const match = profile.pathname.match(/^\/member\/([^/]+)/i);
      if (!match) throw new Error("That URL does not look like a Chess.com member profile.");
      username = decodeURIComponent(match[1]);
    }

    if (!/^[a-zA-Z0-9_-]{1,50}$/.test(username)) {
      throw new Error("Enter a valid Chess.com username.");
    }
    return username.toLowerCase();
  }

  function openGamesDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("house-of-chess-games", 2);
      request.onupgradeneeded = () => {
        const database = request.result;
        const store = database.objectStoreNames.contains("games")
          ? request.transaction.objectStore("games")
          : database.createObjectStore("games", { keyPath: "url" });
        if (!store.indexNames.contains("username")) store.createIndex("username", "username");
        if (!database.objectStoreNames.contains("styleModels")) {
          database.createObjectStore("styleModels", { keyPath: "username" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not open local game storage."));
      request.onblocked = () => reject(new Error("Local game storage is busy in another tab. Close other chess tabs and try again."));
    });
  }

  function saveImportedGames(username, games) {
    return openGamesDatabase().then((database) => new Promise((resolve, reject) => {
      const transaction = database.transaction("games", "readwrite");
      const store = transaction.objectStore("games");
      games.forEach((gameRecord) => store.put(gameRecord));
      transaction.oncomplete = () => {
        const countTransaction = database.transaction("games", "readonly");
        const countRequest = countTransaction.objectStore("games").index("username").count(username);
        countRequest.onsuccess = () => {
          database.close();
          resolve(countRequest.result);
        };
        countRequest.onerror = () => {
          database.close();
          reject(countRequest.error || new Error("Games were saved, but their total could not be counted."));
        };
      };
      transaction.onerror = () => {
        database.close();
        reject(transaction.error || new Error("Could not save imported games to this browser."));
      };
      transaction.onabort = () => {
        database.close();
        reject(transaction.error || new Error("Saving imported games was interrupted."));
      };
    }));
  }

  async function updateImportSummary(username) {
    let database;
    try {
      database = await openGamesDatabase();
      const count = await new Promise((resolve, reject) => {
        const transaction = database.transaction("games", "readonly");
        const request = transaction.objectStore("games").index("username").count(username);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error("Could not count locally saved games."));
      });
      importSummary.textContent = count
        ? `${count} public Chess.com games saved in this browser for ${username}.`
        : "";
      importSummary.hidden = count === 0;
    } catch (error) {
      importSummary.textContent = `Could not read saved games: ${error.message}`;
      importSummary.hidden = false;
    } finally {
      if (database) database.close();
    }
  }

  function getImportedGames(username) {
    return openGamesDatabase().then((database) => new Promise((resolve, reject) => {
      const transaction = database.transaction("games", "readonly");
      const request = transaction.objectStore("games").index("username").getAll(username);
      request.onsuccess = () => {
        database.close();
        resolve(request.result);
      };
      request.onerror = () => {
        database.close();
        reject(request.error || new Error("Could not read the imported game records."));
      };
    }));
  }

  function positionKey(fen) {
    return fen.split(" ").slice(0, 4).join(" ");
  }

  function moveKey(move) {
    return `${move.from}${move.to}${move.promotion || ""}`;
  }

  function addStyleCount(map, key) {
    map.set(key, (map.get(key) || 0) + 1);
  }

  async function buildStyleModel(records, username) {
    const model = { positions: new Map(), targets: new Map(), games: 0, moves: 0, skipped: 0 };
    for (let index = 0; index < records.length; index += 1) {
      if (index && index % 12 === 0) {
        styleSummary.textContent = `Learning move preferences… ${index} of ${records.length} games`;
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      const record = records[index];
      if (record.rules !== "chess" || typeof record.pgn !== "string") {
        model.skipped += 1;
        continue;
      }

      const playedWhite = record.white.toLowerCase() === username;
      const playedBlack = record.black.toLowerCase() === username;
      if (!playedWhite && !playedBlack) {
        model.skipped += 1;
        continue;
      }

      try {
        const parsedGame = new Chess();
        if (!parsedGame.load_pgn(record.pgn)) {
          model.skipped += 1;
          continue;
        }

        const moves = parsedGame.history({ verbose: true });
        const fenHeader = record.pgn.match(/\[FEN "([^"]+)"\]/);
        const position = new Chess(fenHeader ? fenHeader[1] : initialFen);
        let learnedFromGame = false;

        for (const move of moves) {
          const piece = position.get(move.from);
          if (!piece) {
            model.skipped += 1;
            break;
          }

          const isCousinMove = (move.color === "w" && playedWhite) || (move.color === "b" && playedBlack);
          if (isCousinMove) {
            const key = positionKey(position.fen());
            if (!model.positions.has(key)) model.positions.set(key, new Map());
            addStyleCount(model.positions.get(key), moveKey(move));
            addStyleCount(model.targets, `${move.color}:${piece.type}:${move.to}`);
            model.moves += 1;
            learnedFromGame = true;
          }

          const applied = position.move({ from: move.from, to: move.to, promotion: move.promotion });
          if (!applied) {
            model.skipped += 1;
            break;
          }
        }
        if (learnedFromGame) model.games += 1;
      } catch (error) {
        model.skipped += 1;
      }
    }
    return model;
  }

  function styleModelFingerprint(records) {
    const newestImport = records.reduce((latest, record) => Math.max(latest, record.importedAt || 0), 0);
    return `${records.length}:${newestImport}`;
  }

  function readCachedStyleModel(username) {
    return openGamesDatabase().then((database) => new Promise((resolve, reject) => {
      const request = database.transaction("styleModels", "readonly").objectStore("styleModels").get(username);
      request.onsuccess = () => {
        database.close();
        resolve(request.result || null);
      };
      request.onerror = () => {
        database.close();
        reject(request.error || new Error("Could not read the cached play-style model."));
      };
    }));
  }

  function cacheStyleModel(username, fingerprint, model) {
    return openGamesDatabase().then((database) => new Promise((resolve, reject) => {
      const transaction = database.transaction("styleModels", "readwrite");
      transaction.objectStore("styleModels").put({
        username,
        fingerprint,
        positions: Array.from(model.positions, ([fen, moves]) => [fen, Array.from(moves)]),
        targets: Array.from(model.targets),
        games: model.games,
        moves: model.moves,
        skipped: model.skipped
      });
      transaction.oncomplete = () => {
        database.close();
        resolve();
      };
      transaction.onerror = () => {
        database.close();
        reject(transaction.error || new Error("Could not cache the play-style model."));
      };
      transaction.onabort = () => {
        database.close();
        reject(transaction.error || new Error("Caching the play-style model was interrupted."));
      };
    }));
  }

  async function trainStyleModel(username) {
    styleSummary.textContent = `Learning move preferences from ${username}'s saved games…`;
    styleSummary.classList.remove("error");
    try {
      const records = await getImportedGames(username);
      const fingerprint = styleModelFingerprint(records);
      const cached = await readCachedStyleModel(username);
      if (cached && cached.fingerprint === fingerprint) {
        styleModel = {
          positions: new Map(cached.positions.map(([fen, moves]) => [fen, new Map(moves)])),
          targets: new Map(cached.targets),
          games: cached.games,
          moves: cached.moves,
          skipped: cached.skipped
        };
        styleSummary.textContent = `Style ready · ${styleModel.games} games, ${styleModel.moves.toLocaleString()} moves (cached)`;
        return styleModel;
      }

      styleModel = await buildStyleModel(records, username);
      let cacheNote = "";
      try {
        await cacheStyleModel(username, fingerprint, styleModel);
      } catch (error) {
        cacheNote = ` · could not cache model: ${error.message}`;
      }
      const skipped = styleModel.skipped ? ` · ${styleModel.skipped} skipped` : "";
      styleSummary.textContent = styleModel.games
        ? `Style ready · ${styleModel.games} games, ${styleModel.moves.toLocaleString()} moves${skipped}${cacheNote}`
        : `No usable games for ${username}; using local chess search${skipped}${cacheNote}.`;
    } catch (error) {
      styleModel = { positions: new Map(), targets: new Map(), games: 0, moves: 0, skipped: 0 };
      styleSummary.textContent = `Style data unavailable: ${error.message}`;
      styleSummary.classList.add("error");
    }
    return styleModel;
  }

  function evaluatePosition(position) {
    if (position.in_checkmate()) return position.turn() === aiColor ? -100000 : 100000;
    if (position.in_draw()) return 0;

    let whiteScore = 0;
    position.board().forEach((row, rowIndex) => {
      row.forEach((piece, fileIndex) => {
        if (!piece) return;
        const rank = 7 - rowIndex;
        const centerDistance = Math.abs(3.5 - fileIndex) + Math.abs(3.5 - rank);
        const centerBonus = 7 - centerDistance;
        let positional = 0;

        if (piece.type === "p") positional = (piece.color === "w" ? rank - 1 : 6 - rank) * 5 + centerBonus * 2;
        if (piece.type === "n" || piece.type === "b") positional = centerBonus * 5;
        if (piece.type === "r" && ((piece.color === "w" && rank === 6) || (piece.color === "b" && rank === 1))) positional = 18;

        const sign = piece.color === "w" ? 1 : -1;
        whiteScore += sign * (pieceValues[piece.type] + positional);
      });
    });
    return aiColor === "w" ? whiteScore : -whiteScore;
  }

  function moveOrderScore(move) {
    const captureScore = move.captured ? pieceValues[move.captured] * 10 - pieceValues[move.piece] : 0;
    const promotionScore = move.promotion ? pieceValues[move.promotion] : 0;
    return captureScore + promotionScore;
  }

  function minimax(position, depth, alpha, beta) {
    if (position.in_checkmate() || position.in_draw()) return evaluatePosition(position);
    if (depth === 0) return evaluatePosition(position);

    const maximizing = position.turn() === aiColor;
    let bestScore = maximizing ? -Infinity : Infinity;
    const moves = position.moves({ verbose: true }).sort((a, b) => moveOrderScore(b) - moveOrderScore(a));
    for (const move of moves) {
      position.move({ from: move.from, to: move.to, promotion: move.promotion });
      const score = minimax(position, depth - 1, alpha, beta);
      position.undo();

      if (maximizing) {
        bestScore = Math.max(bestScore, score);
        alpha = Math.max(alpha, bestScore);
      } else {
        bestScore = Math.min(bestScore, score);
        beta = Math.min(beta, bestScore);
      }
      if (beta <= alpha) break;
    }
    return bestScore;
  }

  function styleMoveBonus(move, position) {
    const piece = position.get(move.from);
    if (!piece) return 0;
    const targetCount = styleModel.targets.get(`${aiColor}:${piece.type}:${move.to}`) || 0;
    return Math.min(18, 5 * Math.log2(targetCount + 1));
  }

  function chooseAIMove() {
    const candidates = game.moves({ verbose: true }).sort((a, b) => moveOrderScore(b) - moveOrderScore(a));
    const learnedMoves = styleModel.positions.get(positionKey(game.fen()));
    const scoredMoves = [];
    let bestScore = -Infinity;

    candidates.forEach((move) => {
      const styleBonus = styleMoveBonus(move, game);
      game.move({ from: move.from, to: move.to, promotion: move.promotion });
      const score = minimax(game, 2, -Infinity, Infinity) + styleBonus;
      game.undo();
      scoredMoves.push({ move, score });
      if (score > bestScore) {
        bestScore = score;
      }
    });

    if (learnedMoves) {
      const historicallyPopular = scoredMoves
        .filter((entry) => learnedMoves.has(moveKey(entry.move)))
        .sort((a, b) => learnedMoves.get(moveKey(b.move)) - learnedMoves.get(moveKey(a.move)) || b.score - a.score)[0];
      if (historicallyPopular && bestScore - historicallyPopular.score <= 200) return historicallyPopular.move;
    }

    const bestMove = scoredMoves.find((entry) => entry.score === bestScore);
    return bestMove ? bestMove.move : null;
  }

  function queueAIMove() {
    if (!aiMode || game.turn() !== aiColor || game.game_over()) return;
    aiThinking = true;
    aiError = "";
    renderStatus();
    aiTimer = setTimeout(() => {
      aiTimer = null;
      void playAIMove();
    }, 180);
  }

  async function playAIMove() {
    try {
      await styleModelPromise;
      if (!aiMode || game.turn() !== aiColor || game.game_over()) return;
      const move = chooseAIMove();
      if (!move) throw new Error("No legal move was available.");
      const playedMove = game.move({ from: move.from, to: move.to, promotion: move.promotion || "q" });
      if (!playedMove) throw new Error("The selected move could not be played.");
      lastMove = { from: playedMove.from, to: playedMove.to };
      selectedSquare = null;
      legalMoves = [];
    } catch (error) {
      aiError = `AI move failed: ${error.message}`;
    } finally {
      aiThinking = false;
      render();
    }
  }

  function importedGameRecord(game, username) {
    if (!game || typeof game.url !== "string" || typeof game.pgn !== "string") return null;
    const dateHeader = game.pgn.match(/\[Date "([^"]+)"\]/);
    return {
      url: game.url,
      username,
      pgn: game.pgn,
      date: dateHeader ? dateHeader[1] : "",
      timeClass: game.time_class || "",
      rules: game.rules || "chess",
      white: game.white && game.white.username ? game.white.username : "",
      black: game.black && game.black.username ? game.black.username : "",
      importedAt: Date.now()
    };
  }

  async function importChessComGames(username, range) {
    importController = new AbortController();
    const signal = importController.signal;
    startImportButton.disabled = true;
    openImportButton.disabled = true;
    importStatus.classList.remove("error");

    try {
      importStatus.textContent = "Looking up public game archives…";
      const archivesResponse = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(username)}/games/archives`, { signal });
      if (!archivesResponse.ok) {
        throw new Error(archivesResponse.status === 404
          ? "Profile not found or it has no public game archives."
          : `Chess.com returned HTTP ${archivesResponse.status} while looking up this profile.`);
      }
      const archiveData = await archivesResponse.json();
      if (!Array.isArray(archiveData.archives)) {
        throw new Error("Chess.com returned an unexpected archive response.");
      }

      let archives = archiveData.archives;
      if (range !== "all") {
        const earliest = new Date();
        earliest.setUTCMonth(earliest.getUTCMonth() - Number(range) + 1);
        const cutoff = `${earliest.getUTCFullYear()}/${String(earliest.getUTCMonth() + 1).padStart(2, "0")}`;
        archives = archives.filter((url) => {
          const month = url.match(/\/games\/(\d{4})\/(\d{2})$/);
          return month && `${month[1]}/${month[2]}` >= cutoff;
        });
      }

      const gamesToSave = [];
      const failedMonths = [];
      for (let index = 0; index < archives.length; index += 1) {
        if (signal.aborted) break;
        const archiveUrl = archives[index];
        const month = archiveUrl.match(/\/(\d{4})\/(\d{2})$/);
        importStatus.textContent = `Fetching archive ${index + 1} of ${archives.length}${month ? ` (${month[1]}-${month[2]})` : ""}…`;
        try {
          const response = await fetch(archiveUrl, { signal });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const archive = await response.json();
          if (!Array.isArray(archive.games)) throw new Error("Invalid archive data");
          archive.games.forEach((game) => {
            const record = importedGameRecord(game, username);
            if (record) gamesToSave.push(record);
          });
        } catch (error) {
          if (error.name === "AbortError") break;
          failedMonths.push(`${month ? `${month[1]}-${month[2]}` : archiveUrl}: ${error.message}`);
        }
      }

      importStatus.textContent = "Saving public game records in this browser…";
      const totalSaved = await saveImportedGames(username, gamesToSave);
      await updateImportSummary(username);
      if (username === styleUsername) {
        styleModelPromise = trainStyleModel(username);
        await styleModelPromise;
      }
      const stopped = signal.aborted;
      let message = `${stopped ? "Import stopped." : "Import complete."} Synced ${gamesToSave.length} games; ${totalSaved} total saved for ${username}.`;
      if (failedMonths.length) message += ` ${failedMonths.length} archive(s) could not be read.`;
      importStatus.textContent = message;
      if (failedMonths.length) importStatus.classList.add("error");
    } catch (error) {
      importStatus.textContent = error.name === "AbortError"
        ? "Import stopped before any games were saved."
        : error.message || "Could not import Chess.com games.";
      importStatus.classList.add("error");
    } finally {
      startImportButton.disabled = false;
      openImportButton.disabled = false;
      importController = null;
    }
  }

  function getGameStatus() {
    if (game.in_checkmate()) return `${game.turn() === "w" ? "Black" : "White"} wins by checkmate`;
    if (game.in_stalemate()) return "Draw by stalemate";
    if (game.in_threefold_repetition()) return "Draw by threefold repetition";
    if (game.insufficient_material()) return "Draw by insufficient material";
    if (game.in_draw()) return "Draw by the 50-move rule";
    if (game.in_check()) return `${game.turn() === "w" ? "White" : "Black"} to move · Check`;
    return `${game.turn() === "w" ? "White" : "Black"} to move`;
  }

  function renderHistory() {
    const moves = game.history();
    moveListElement.replaceChildren();
    for (let index = 0; index < moves.length; index += 2) {
      const row = document.createElement("li");
      row.className = "move-row";

      const number = document.createElement("span");
      number.className = "move-number";
      number.textContent = `${Math.floor(index / 2) + 1}.`;
      row.append(number);

      const whiteMove = document.createElement("span");
      whiteMove.className = `move-san${index === moves.length - 1 ? " latest" : ""}`;
      whiteMove.textContent = moves[index];
      row.append(whiteMove);

      const blackMove = document.createElement("span");
      blackMove.className = `move-san${index + 1 === moves.length - 1 ? " latest" : ""}`;
      blackMove.textContent = moves[index + 1] || "";
      row.append(blackMove);
      moveListElement.append(row);
    }

    historyEmptyElement.hidden = moves.length > 0;
    moveCountElement.textContent = `${moves.length} ${moves.length === 1 ? "MOVE" : "MOVES"}`;
    const latestRow = moveListElement.lastElementChild;
    if (latestRow) latestRow.scrollIntoView({ block: "nearest" });
  }

  function renderStatus() {
    const turn = game.turn();
    const isOver = game.game_over();
    let status = getGameStatus();
    if (aiError) status = aiError;
    else if (aiMode && !isOver) {
      if (aiThinking) status = "King_Freeblade is thinking…";
      else if (turn === aiColor) status = game.in_check() ? "King_Freeblade to move · Check" : "King_Freeblade to move";
      else status = game.in_check() ? "Your move · Check" : "Your move";
    }
    turnStatusElement.textContent = status;
    turnCardElement.dataset.color = turn;
    turnPieceElement.className = `turn-piece piece-icon ${turn === "w" ? "white-piece" : "black-piece"} piece-p`;
    document.getElementById("white-name").textContent = aiMode ? "You" : "White";
    document.getElementById("white-caption").textContent = aiMode ? "Player 1" : "Player 1";
    document.getElementById("black-name").textContent = aiMode ? "King_Freeblade" : "Black";
    document.getElementById("black-caption").textContent = aiMode ? "Chess.com style" : "Player 2";

    const blackAvatar = document.querySelector("#black-player .player-avatar");
    if (blackAvatar) {
      if (aiMode) {
        blackAvatar.classList.add("freeblade-avatar");
        if (!blackAvatar.querySelector("img.freeblade-icon")) {
          blackAvatar.replaceChildren();
          const avatarImage = document.createElement("img");
          avatarImage.className = "freeblade-icon";
          avatarImage.src = "assets/bots/freeblade_bot.png";
          avatarImage.alt = "King_Freeblade";
          blackAvatar.append(avatarImage);
        }
      } else {
        blackAvatar.classList.remove("freeblade-avatar");
        if (!blackAvatar.querySelector(".piece-icon")) {
          blackAvatar.replaceChildren();
          const pieceIcon = document.createElement("span");
          pieceIcon.className = "piece-icon black-piece piece-k";
          blackAvatar.append(pieceIcon);
        }
      }
    }
    document.getElementById("white-player").classList.toggle("active", !isOver && turn === "w");
    document.getElementById("black-player").classList.toggle("active", !isOver && turn === "b");
    undoButton.disabled = game.history().length === 0 || aiThinking;
  }

  function render() {
    renderBoard();
    renderHistory();
    renderStatus();
  }

  document.getElementById("new-game").addEventListener("click", () => {
    if (aiTimer) clearTimeout(aiTimer);
    aiTimer = null;
    aiThinking = false;
    aiError = "";
    game.reset();
    selectedSquare = null;
    legalMoves = [];
    lastMove = null;
    if (promotionDialog.open) promotionDialog.close();
    render();
  });

  undoButton.addEventListener("click", () => {
    if (aiThinking) return;
    let move = game.undo();
    if (!move) return;
    if (aiMode && game.history().length) game.undo();
    const history = game.history({ verbose: true });
    const previousMove = history[history.length - 1];
    lastMove = previousMove ? { from: previousMove.from, to: previousMove.to } : null;
    selectedSquare = null;
    legalMoves = [];
    render();
  });

  document.getElementById("flip-board").addEventListener("click", () => {
    flipped = !flipped;
    renderBoard();
  });

  openImportButton.addEventListener("click", () => {
    importStatus.textContent = "";
    importStatus.classList.remove("error");
    importDialog.showModal();
  });

  document.getElementById("close-import").addEventListener("click", () => {
    importDialog.close();
  });

  importDialog.addEventListener("close", () => {
    if (importController) importController.abort();
  });

  importForm.addEventListener("submit", (event) => {
    event.preventDefault();
    let username;
    try {
      username = normalizeChessComUsername(document.getElementById("chesscom-username").value);
    } catch (error) {
      importStatus.textContent = error.message;
      importStatus.classList.add("error");
      return;
    }
    importChessComGames(username, document.getElementById("import-range").value);
  });

  promotionDialog.addEventListener("close", () => {
    selectedSquare = null;
    legalMoves = [];
    renderBoard();
  });

  styleModelPromise = trainStyleModel(styleUsername);
  updateImportSummary(styleUsername);
  render();
})();
