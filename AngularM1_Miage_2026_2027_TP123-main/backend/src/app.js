import express from "express";
import cors from "cors";
import multer from "multer";
import jwt from "jsonwebtoken";
import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { User } from "./models/User.js";
import { Track } from "./models/Track.js";
import { Favorite } from "./models/Favorite.js";
import {
  canAccessTrack,
  canDownloadTrack,
  canFavoriteTrack,
  isTrackVisibility,
} from "./track-access.js";

// Les fichiers audio restent sur le disque du serveur dans ce TP.
// MongoDB ne conserve que leurs métadonnées : titre, nom, taille, etc.
const UPLOADS = path.resolve("data/uploads");

try {
  // mkdirSync est utilisé au démarrage : l'application doit disposer de ce
  // dossier avant de pouvoir accepter le premier upload.
  fs.mkdirSync(UPLOADS, { recursive: true });
  console.log(`[startup] Dossier des uploads prêt : ${UPLOADS}`);
} catch (error) {
  console.error("[startup] Impossible de créer le dossier des uploads", error);
  throw error;
}

// Ce secret reste côté serveur. Il ne doit jamais être copié dans Angular.
const SECRET = process.env.JWT_SECRET || "tp1-development-secret";

// La taille maximale d'un fichier audio est de 25 Mo. Les fichiers plus gros
// sont refusés par Multer avant d'être écrits sur le disque.
const MAX_FILE_SIZE = 25 * 1024 * 1024;
const MAX_COVER_SIZE = 5 * 1024 * 1024;

// Les types MIME autorisés correspondent aux formats demandés dans le sujet.
const allowed = new Set([
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/mp4",
  "audio/x-m4a",
]);
const allowedCoverTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

/**
 * Crée un jeton JWT contenant uniquement l'identité nécessaire à l'API.
 * Le mot de passe n'est jamais placé dans le token. `sub` signifie subject
 * et contient l'identifiant MongoDB de l'utilisateur.
 */
function token(user) {
  console.log(`[auth] Création d'un token pour l'utilisateur ${user.id}`);
  return jwt.sign({ sub: user.id, email: user.email }, SECRET, {
    expiresIn: "2h",
  });
}

/** Middleware Express qui protège les routes privées. */
function auth(req, res, next) {
  const raw = req.headers.authorization;

  // Le token est transmis dans l'en-tête Authorization sous la forme
    // "Authorization: Bearer <token>". Le préfixe "Bearer " est obligatoire pour que
    // le middleware sache qu'il s'agit d'un JWT et non d'un autre type de jeton.
  if (!raw?.startsWith("Bearer ")) {
    console.warn(`[auth] Authorization absente pour ${req.method} ${req.path}`);
    return res.status(401).json({ message: "Authentification requise" });
  }

  try {
    // jwt.verify vérifie la signature et la date d'expiration du token.
    // On ne logue jamais sa valeur, car un JWT permettrait une usurpation.
    req.auth = jwt.verify(raw.slice(7), SECRET);
    console.log(`[auth] Token accepté pour ${req.auth.sub}`);
    next();
  } catch (error) {
    console.error("[auth] Token invalide ou expiré", error);
    return res.status(401).json({ message: "Jeton invalide ou expiré" });
  }
}

/*
 * Multer transforme une requête HTTP multipart/form-data en données exploitables
 * par Express et traite les fichiers envoyés par un formulaire HTML.
 * Documentation officielle : https://github.com/expressjs/multer
 *
 * diskStorage indique que Multer écrit directement le fichier sur disque.
 * Chaque callback doit appeler cb(error, value) : null signifie qu'il n'y a
 * pas d'erreur. Le nom aléatoire évite les collisions entre utilisateurs.
 */
const storage = multer.diskStorage({
  destination: (_request, _file, callback) => {
    console.debug(`[multer] Destination sélectionnée : ${UPLOADS}`);
    callback(null, UPLOADS);
  },
  filename: (_request, file, callback) => {
    const filename =
      crypto.randomUUID() + path.extname(file.originalname).toLowerCase();
    console.log(`[multer] Nom de stockage généré pour ${file.originalname}`);
    callback(null, filename);
  },
});

/*
 * limits.fileSize protège le serveur contre les fichiers audio trop volumineux.
 * fileFilter est appelé avant l'enregistrement : accepter le fichier appelle
 * callback(null, true), le refuser transmet une vraie Error à Express.
 */
const upload = multer({
  storage,
  // A complete request can contain four fields and two files. Busboy emits
  // partsLimit when the counter reaches its limit, so allow one above six.
  limits: { fileSize: MAX_FILE_SIZE, files: 2, fields: 4, parts: 7 },
  fileFilter: (_request, file, callback) => {
    const acceptedType =
      (file.fieldname === "audio" && allowed.has(file.mimetype)) ||
      (file.fieldname === "cover" && allowedCoverTypes.has(file.mimetype));
    if (acceptedType) {
      console.log(`[multer] Type accepté pour ${file.fieldname} : ${file.mimetype}`);
      return callback(null, true);
    }

    const message = file.fieldname === "cover"
      ? "Format de couverture non accepté"
      : "Format audio non accepté";
    const error = new Error(message);
    console.error(`[multer] Type refusé pour ${file.fieldname} : ${file.mimetype}`, error);
    return callback(error);
  },
});

const parseTrackFiles = upload.fields([
  { name: "audio", maxCount: 1 },
  { name: "cover", maxCount: 1 },
]);

async function removeUploadedFiles(files) {
  const uploadedFiles = Object.values(files || {}).flat();
  await Promise.all(
    uploadedFiles.map(async (file) => {
      try {
        await fsPromises.unlink(file.path);
      } catch (error) {
        if (error.code !== "ENOENT") {
          console.error(`[upload] Impossible de supprimer le fichier temporaire ${file.path}`, error);
          throw error;
        }
      }
    }),
  );
}

async function hasValidCoverSignature(file) {
  const fileHandle = await fsPromises.open(file.path, "r");
  try {
    const signature = Buffer.alloc(12);
    const { bytesRead } = await fileHandle.read(signature, 0, signature.length, 0);
    if (file.mimetype === "image/jpeg") {
      return bytesRead >= 3 && signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff;
    }
    if (file.mimetype === "image/png") {
      return signature.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    }
    return file.mimetype === "image/webp" &&
      bytesRead >= 12 &&
      signature.toString("ascii", 0, 4) === "RIFF" &&
      signature.toString("ascii", 8, 12) === "WEBP";
  } finally {
    await fileHandle.close();
  }
}

function trackUpload(req, res, next) {
  parseTrackFiles(req, res, async (error) => {
    if (!error) return next();
    try {
      await removeUploadedFiles(req.files);
    } catch (cleanupError) {
      console.error("[upload] Nettoyage après échec multipart incomplet", cleanupError);
    }
    next(error);
  });
}

/**
 * Construit l'application Express sans ouvrir de port.
 * Cette séparation permet au serveur réel et aux tests de créer la même
 * application. Le port est ouvert uniquement dans server.js.
 */
export function createApp() {
  const app = express();

  // Journaliser la fin de chaque requête permet de suivre méthode, URL,
  // statut et durée sans exposer les corps contenant des mots de passe.
  app.use((req, res, next) => {
    const startedAt = Date.now();
    res.on("finish", () => {
      console.log(
        `[http] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - startedAt} ms)`,
      );
    });
    next();
  });

  // CORS est nécessaire pour que le frontend Angular puisse appeler l'API.
  // C'est-à-dire que le navigateur autorise les requêtes cross-origin depuis localhost:4200.
  // Dans un vrai projet, il est recommandé de limiter les origines autorisées.
  app.use(cors());

  // Express ne gère pas nativement le JSON : ce middleware transforme le corps JSON en objet JavaScript 
  // accessible via req.body.
  // Il est placé avant les routes pour que toutes les requêtes JSON soient traitées.
  app.use(express.json());

  /** Endpoint public utilisé pour vérifier que l'API répond. */
  app.get("/api/health", (_req, res) => {
    console.log("[health] Vérification de l'API");
    res.json({ status: "ok" });
  });

  /** Requête POST pour "insertion" de donnée.
   * Inscrit un utilisateur et renvoie un token avec ses données publiques. 
   * @param {Object} req - La requête HTTP.
   * @param {Object} res - La réponse HTTP.
   * @param {Function} next - La fonction de middleware suivante.
   */
  app.post("/api/auth/register", async (req, res, next) => {
    try {
      const { name, email, password } = req.body || {};
      console.log(`[auth] Tentative d'inscription pour ${email || "email absent"}`);

      if (!name || !email || !password || password.length < 8) {
        console.warn("[auth] Inscription refusée : données invalides ou incomplètes");
        return res.status(400).json({
          message: "Nom, email et mot de passe de 8 caractères requis",
        });
      }

      // Vérifie si l'email est déjà utilisé avant de créer un nouvel utilisateur.
      if (await User.exists({ email: String(email).toLowerCase() })) {
        console.warn(`[auth] Email déjà utilisé : ${email}`);
        return res.status(409).json({ message: "Email déjà utilisé" });
      }

      // Crée l'utilisateur et le stocke dans MongoDB. Le mot de passe est haché
      // par le hook pre('validate') défini dans le schéma Mongoose.
      const user = await User.create({ name, email, password });
      console.log(`[auth] Utilisateur créé : ${user.id}`);
      res.status(201).json({ token: token(user), user: user.toPublic() });
    } catch (error) {
      console.error("[auth] Erreur pendant l'inscription", error);
      next(error);
    }
  });

  /** Vérifie les identifiants et ouvre une session JWT. Les identifiants sont envoyés dans le corps de la 
   * requête par un HTTP POST. */
  app.post("/api/auth/login", async (req, res, next) => {
    try {
        // req.body est déjà un objet JavaScript grâce au middleware express.json() placé plus haut.
        // il contient les champs email et password envoyés par le frontend Angular.
      const email = String(req.body?.email || "").toLowerCase();
      console.log(`[auth] Tentative de connexion pour ${email || "email absent"}`);

      // Sélectionne le mot de passe haché pour vérifier les identifiants.
      // User est un modèle Mongoose qui correspond au schéma défini dans models/User.js.
      // on envoie les requête à MongoDB via cet objet. Le mot de passe haché est stocké dans 
      // passwordHash, mais il n'est pas renvoyé par défaut dans les requêtes pour 
      // des raisons de sécurité.
      const user = await User.findOne({ email }).select("+passwordHash");

      if (!user || !(await user.verifyPassword(req.body?.password || ""))) {
        console.warn(`[auth] Identifiants incorrects pour ${email}`);
        return res.status(401).json({ message: "Identifiants incorrects" });
      }

      console.log(`[auth] Connexion réussie : ${user.id}`);
      res.json({ token: token(user), user: user.toPublic() });
    } catch (error) {
      console.error("[auth] Erreur pendant la connexion", error);
      next(error);
    }
  });

  /** Retourne le profil public de l'utilisateur identifié par le JWT. 
   * Les paramètres sont :
   * @param auth - Le middleware qui vérifie le JWT et ajoute req.auth. 
   * @param {Object} req - La requête HTTP.
   * @param {Object} res - La réponse HTTP.
   * @param {Function} next - La fonction de middleware suivante.
  */
  app.get("/api/users/me", auth, async (req, res, next) => {
    try {
        // req.auth.sub contient l'identifiant MongoDB de l'utilisateur 
        // extrait du JWT par le middleware auth. ici req.auth est un objet ajouté par le middleware 
        // auth à la requête, et sub est la propriété qui contient l'identifiant de l'utilisateur.
      const user = await User.findById(req.auth.sub);
      if (!user) {
        console.warn(`[user] Profil introuvable : ${req.auth.sub}`);
        return res.status(404).json({ message: "Utilisateur inconnu" });
      }

      console.log(`[user] Profil envoyé : ${user.id}`);
      res.json(user.toPublic());
    } catch (error) {
      console.error("[user] Erreur de lecture du profil", error);
      next(error);
    }
  });

  /** Modifie uniquement le nom de l'utilisateur connecté. */
  app.put("/api/users/me", auth, async (req, res, next) => {
    try {
      const user = await User.findByIdAndUpdate(
        req.auth.sub,
        { $set: { name: req.body?.name } },
        { new: true, runValidators: true },
      );

      if (!user) {
        console.warn(`[user] Mise à jour impossible : ${req.auth.sub}`);
        return res.status(404).json({ message: "Utilisateur inconnu" });
      }

      console.log(`[user] Nom mis à jour : ${user.id}`);
      res.json(user.toPublic());
    } catch (error) {
      console.error("[user] Erreur de mise à jour du profil", error);
      next(error);
    }
  });

  /** Retourne une page filtrée des pistes du propriétaire connecté. */
  app.get("/api/tracks", auth, async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 5));
      const filter = { ownerId: req.auth.sub };
      const visibility = String(req.query.visibility || "").trim();
      if (visibility && !isTrackVisibility(visibility)) {
        return res.status(400).json({ message: "Visibilité invalide" });
      }
      if (visibility === "private") {
        filter.$or = [
          { visibility: "private" },
          { visibility: { $exists: false } },
        ];
      } else if (visibility) {
        filter.visibility = visibility;
      }
      const search = String(req.query.search || "").trim().slice(0, 100);
      if (search) {
        const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        filter.title = { $regex: escapedSearch, $options: "i" };
      }

      console.log(`[tracks] Lecture page=${page}, limit=${limit}, search=${Boolean(search)}, user=${req.auth.sub}`);

      // La lecture des pistes et le comptage total sont parallélisés pour réduire la latence.
      // on utilise Promise.all pour exécuter les deux opérations en parallèle. 
      // Track.find() récupère les pistes de l'utilisateur avec pagination, 
      // tandis que Track.countDocuments() compte le nombre total de pistes pour cet utilisateur.
      // Promise.all attend que les deux opérations soient terminées avant de continuer et les résultats
        // sont stockés dans les variables items et total.
      const [items, total] = await Promise.all([
        Track.find(filter)
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .select("-storedName -coverStoredName -coverSize")
          .lean(),
        Track.countDocuments(filter),
      ]);

      // items.map(track) crée un nouveau tableau publicItems en transformant chaque piste pour inclure 
      // uniquement les champs nécessaires à l'API.
      // L'identifiant MongoDB (_id) est converti en chaîne de caractères (id) pour être plus lisible 
      // côté frontend.
      // Le champ _id (généré par MongoDB) est supprimé pour éviter de l'exposer dans la réponse JSON.
      const publicItems = items.map((track) => ({
        ...track,
        id: String(track._id),
        style: track.style || "Non renseigné",
        country: track.country || null,
        visibility: track.visibility || "private",
        _id: undefined,
      }));

      console.log(`[tracks] ${publicItems.length} piste(s) envoyée(s) sur ${total}`);

      // envoi de la réponse JSON avec les pistes publiques, la page actuelle, la limite par page, 
      // le nombre total de pistes et le nombre total de pages.
      res.json({
        items: publicItems,
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (error) {
      console.error("[tracks] Erreur de pagination", error);
      next(error);
    }
  });

  /** Recherche les pistes publiques par titre et style, réservée aux comptes connectés. */
  app.get("/api/tracks/public", auth, async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 5));
      const filter = { visibility: "public" };
      const search = String(req.query.search || "").trim().slice(0, 100);
      const style = String(req.query.style || "").trim().slice(0, 50);
      if (search) {
        const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        filter.title = { $regex: escapedSearch, $options: "i" };
      }
      if (style) filter.style = style;

      const [items, total] = await Promise.all([
        Track.find(filter)
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .select("-ownerId -storedName -coverStoredName -coverSize")
          .lean(),
        Track.countDocuments(filter),
      ]);
      const favoriteDocs = items.length
        ? await Favorite.find({
            userId: req.auth.sub,
            trackId: { $in: items.map((item) => item._id) },
          }).select("trackId").lean()
        : [];
      const favoriteIds = new Set(favoriteDocs.map(({ trackId }) => String(trackId)));
      const publicItems = items.map(({ _id, ...track }) => ({
        ...track,
        id: String(_id),
        style: track.style || "Non renseigné",
        country: track.country || null,
        visibility: "public",
        isFavorite: favoriteIds.has(String(_id)),
      }));

      res.json({
        items: publicItems,
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (error) {
      console.error("[tracks] Erreur de recherche des pistes publiques", error);
      next(error);
    }
  });

  /** Retourne les favoris encore publics du compte connecté. */
  app.get("/api/tracks/favorites", auth, async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 5));
      const favoriteDocs = await Favorite.find({ userId: req.auth.sub })
        .sort({ createdAt: -1 })
        .select("trackId")
        .lean();
      const favoriteTrackIds = favoriteDocs.map(({ trackId }) => trackId);
      const tracks = favoriteTrackIds.length
        ? await Track.find({
            _id: { $in: favoriteTrackIds },
            visibility: "public",
          })
            .select("-ownerId -storedName -coverStoredName -coverSize")
            .lean()
        : [];
      const tracksById = new Map(tracks.map((track) => [String(track._id), track]));
      const orderedTracks = favoriteTrackIds.flatMap((trackId) => {
        const track = tracksById.get(String(trackId));
        return track ? [track] : [];
      });
      const total = orderedTracks.length;
      const items = orderedTracks.slice((page - 1) * limit, page * limit);
      const publicItems = items.map(({ _id, ...track }) => ({
        ...track,
        id: String(_id),
        style: track.style || "Non renseigné",
        country: track.country || null,
        visibility: "public",
        isFavorite: true,
      }));

      res.json({
        items: publicItems,
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (error) {
      console.error("[tracks] Erreur de lecture des favoris", error);
      next(error);
    }
  });

  /** Ajoute une piste publique aux favoris du compte connecté. */
  app.put("/api/tracks/:id/favorite", auth, async (req, res, next) => {
    try {
      const track = await Track.findById(req.params.id).select("_id visibility");
      if (!track || !canFavoriteTrack(track)) {
        return res.status(404).json({ message: "Piste publique inconnue" });
      }

      await Favorite.updateOne(
        { userId: req.auth.sub, trackId: track._id },
        { $setOnInsert: { userId: req.auth.sub, trackId: track._id } },
        { upsert: true },
      );
      res.json({ favorite: true });
    } catch (error) {
      console.error("[tracks] Erreur d'ajout aux favoris", error);
      next(error);
    }
  });

  /** Retire une piste des favoris du compte connecté. */
  app.delete("/api/tracks/:id/favorite", auth, async (req, res, next) => {
    try {
      await Favorite.deleteOne({ userId: req.auth.sub, trackId: req.params.id });
      res.json({ favorite: false });
    } catch (error) {
      console.error("[tracks] Erreur de retrait des favoris", error);
      next(error);
    }
  });

  /** Modifie la visibilité d'une piste appartenant à l'utilisateur connecté. */
  app.patch("/api/tracks/:id/visibility", auth, async (req, res, next) => {
    try {
      const { visibility } = req.body || {};
      if (!isTrackVisibility(visibility)) {
        return res.status(400).json({ message: "Visibilité invalide" });
      }

      const track = await Track.findOneAndUpdate(
        { _id: req.params.id, ownerId: req.auth.sub },
        { $set: { visibility } },
        { new: true, runValidators: true },
      );
      if (!track) {
        return res.status(404).json({ message: "Piste inconnue" });
      }

      res.json(track.toPublic());
    } catch (error) {
      console.error("[tracks] Erreur de mise à jour de la visibilité", error);
      next(error);
    }
  });

  /**
   * Reçoit le champ audio, le titre, le style, le pays facultatif et la visibilité.
   * Les fichiers sont stockés sur disque; seules leurs métadonnées sont conservées dans MongoDB.
   */
  app.post(
    "/api/tracks",
    auth,
    trackUpload,
    async (req, res, next) => {
      try {
        const audio = req.files?.audio?.[0];
        const cover = req.files?.cover?.[0];
        if (!audio) {
          await removeUploadedFiles(req.files);
          console.warn(`[tracks] Upload sans fichier par ${req.auth.sub}`);
          return res.status(400).json({ message: "Fichier audio requis" });
        }
        const style = typeof req.body.style === "string" ? req.body.style.trim() : "";
        const country = typeof req.body.country === "string" ? req.body.country.trim() : "";
        const visibility = req.body.visibility || "private";
        if (!style || style.length > 50) {
          await removeUploadedFiles(req.files);
          return res.status(400).json({ message: "Style musical requis (50 caractères maximum)" });
        }
        if (country.length > 80) {
          await removeUploadedFiles(req.files);
          return res.status(400).json({ message: "Le pays ne doit pas dépasser 80 caractères" });
        }
        if (!isTrackVisibility(visibility)) {
          await removeUploadedFiles(req.files);
          return res.status(400).json({ message: "Visibilité invalide" });
        }
        if (cover && cover.size > MAX_COVER_SIZE) {
          await removeUploadedFiles(req.files);
          return res.status(400).json({ message: "La couverture ne doit pas dépasser 5 Mo" });
        }
        if (cover && !(await hasValidCoverSignature(cover))) {
          await removeUploadedFiles(req.files);
          return res.status(400).json({ message: "Le contenu de la couverture ne correspond pas à son format" });
        }

        const track = await Track.create({
          ownerId: req.auth.sub,
          title: req.body.title || audio.originalname,
          style,
          ...(country && { country }),
          visibility,
          originalName: audio.originalname,
          storedName: audio.filename,
          mimeType: audio.mimetype,
          size: audio.size,
          ...(cover && {
            coverStoredName: cover.filename,
            coverMimeType: cover.mimetype,
            coverSize: cover.size,
          }),
        });

        console.log(`[tracks] Upload enregistré : ${track.id}`);
        res.status(201).json(track.toPublic());
      } catch (error) {
        console.error("[tracks] Erreur après l'enregistrement du fichier", error);
        if (req.files) {
          try {
            await removeUploadedFiles(req.files);
          } catch (cleanupError) {
            console.error("[tracks] Nettoyage impossible après échec de l'upload", cleanupError);
          }
        }
        next(error);
      }
    },
  );

  /** Envoie le contenu binaire d'une piste après vérification de sa propriété. */
  app.get("/api/tracks/:id/audio", auth, async (req, res, next) => {
    try {
      const track = await Track.findById(req.params.id).select("+storedName");

      if (!track || !canAccessTrack(track, req.auth.sub)) {
        console.warn(`[tracks] Audio introuvable ou interdit : ${req.params.id}`);
        return res.status(404).json({ message: "Piste inconnue" });
      }

      const audioPath = path.join(UPLOADS, track.storedName);
      res.type(track.mimeType);
      // Ce callback permet de loguer le succès ou l'erreur du transfert.
      res.sendFile(audioPath, (error) => {
        if (error) {
          console.error(`[tracks] Erreur d'envoi audio ${track.id}`, error);
          if (!res.headersSent) next(error);
          return;
        }
        console.log(`[tracks] Audio envoyé : ${track.id}`);
      });
    } catch (error) {
      console.error("[tracks] Erreur de préparation du flux audio", error);
      next(error);
    }
  });

  /** Télécharge une piste uniquement pour son propriétaire. */
  app.get("/api/tracks/:id/download", auth, async (req, res, next) => {
    try {
      const track = await Track.findById(req.params.id).select("+storedName");
      if (!track || !canDownloadTrack(track, req.auth.sub)) {
        console.warn(`[tracks] Téléchargement introuvable ou interdit : ${req.params.id}`);
        return res.status(404).json({ message: "Piste inconnue" });
      }

      res.download(
        path.join(UPLOADS, track.storedName),
        track.originalName,
        (error) => {
          if (error) {
            console.error(`[tracks] Erreur de téléchargement ${track.id}`, error);
            if (!res.headersSent) next(error);
            return;
          }
          console.log(`[tracks] Téléchargement envoyé : ${track.id}`);
        },
      );
    } catch (error) {
      console.error("[tracks] Erreur de préparation du téléchargement", error);
      next(error);
    }
  });

  /** Envoie la couverture d'une piste appartenant à l'utilisateur connecté. */
  app.get("/api/tracks/:id/cover", auth, async (req, res, next) => {
    try {
      const track = await Track.findById(req.params.id).select("+coverStoredName");

      if (!track || !canAccessTrack(track, req.auth.sub) || !track.coverStoredName) {
        return res.status(404).json({ message: "Couverture inconnue" });
      }

      res.set("Cache-Control", "private, no-store");
      res.type(track.coverMimeType);
      res.sendFile(path.join(UPLOADS, track.coverStoredName), (error) => {
        if (error) {
          console.error(`[tracks] Erreur d'envoi de couverture ${track.id}`, error);
          if (!res.headersSent) next(error);
          return;
        }
        console.log(`[tracks] Couverture envoyée : ${track.id}`);
      });
    } catch (error) {
      console.error("[tracks] Erreur de préparation de la couverture", error);
      next(error);
    }
  });

  /** Supprime la métadonnée et le fichier physique correspondant. */
  app.delete("/api/tracks/:id", auth, async (req, res, next) => {
    try {
      const track = await Track.findOneAndDelete({
        _id: req.params.id,
        ownerId: req.auth.sub,
      }).select("+storedName +coverStoredName");

      if (!track) {
        console.warn(`[tracks] Suppression impossible : ${req.params.id}`);
        return res.status(404).json({ message: "Piste inconnue" });
      }

      const storedPaths = [track.storedName, track.coverStoredName]
        .filter(Boolean)
        .map((storedName) => path.join(UPLOADS, storedName));
      try {
        await Promise.all(storedPaths.map((storedPath) => fsPromises.unlink(storedPath)));
        console.log(`[tracks] Fichiers audio et couverture supprimés pour ${track.id}`);
      } catch (error) {
        console.error(`[tracks] Fichier audio/couverture non supprimé pour ${track.id}`, error);
        return res.status(500).json({
          message: "Métadonnée supprimée, mais un fichier associé n'a pas pu être supprimé",
        });
      }

      res.status(204).end();
    } catch (error) {
      console.error("[tracks] Erreur de suppression", error);
      next(error);
    }
  });

  /** Gestionnaire central des erreurs connues de l'application. */
  app.use((error, _req, res, next) => {
    console.error("[error] Erreur reçue par le gestionnaire central", error);

    if (
      error instanceof multer.MulterError ||
      error?.message === "Format audio non accepté" ||
      error?.message === "Format de couverture non accepté"
    ) {
      return res.status(400).json({ message: error.message });
    }
    if (error?.name === "ValidationError") {
      return res.status(400).json({ message: error.message });
    }
    if (error?.name === "CastError") {
      return res.status(404).json({ message: "Ressource inconnue" });
    }

    next(error);
  });

  return app;
}
