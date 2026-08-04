import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { MongoClient, ObjectId, ServerApiVersion } from "mongodb";
import upload from "./middleware/upload.js";
import cloudinary from "./utils/cloudinary.js";
import streamifier from "streamifier";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const uri = process.env.MONGO_URI;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

let db = null;

// ✅ Lazy DB connection - connects on first request
async function getDb() {
  if (!db) {
    await client.connect();
    db = client.db("idCardDB");
    console.log("MongoDB Connected ✅");
  }
  return db;
}

/* =========================
   📌 UPLOAD API
========================= */
app.post("/api/upload", upload.single("image"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).send({
        success: false,
        message: "No image selected",
      });
    }

    const streamUpload = () => {
      return new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { folder: "NR-Smart-ID-Card" },
          (error, result) => {
            if (result) {
              resolve(result);
            } else {
              reject(error);
            }
          }
        );
        streamifier.createReadStream(req.file.buffer).pipe(stream);
      });
    };

    const result = await streamUpload();

    res.send({
      success: true,
      url: result.secure_url,
      public_id: result.public_id,
    });
  } catch (err) {
    console.log(err);
    res.status(500).send({
      success: false,
      message: "Upload Failed",
    });
  }
});

/* =========================
   🔐 VERIFY SCHOOL PIN
========================= */
app.post("/api/schools/verify-pin", async (req, res) => {
  try {
    const database = await getDb();
    const schoolCollection = database.collection("schools");
    
    const { schoolId, pin } = req.body;

    const school = await schoolCollection.findOne({
      _id: new ObjectId(schoolId),
    });

    if (!school) {
      return res.status(404).send({
        success: false,
        message: "School not found",
      });
    }

    if (school.pin !== pin) {
      return res.status(401).send({
        success: false,
        message: "Invalid PIN",
      });
    }

    res.send({ success: true, school });
  } catch (err) {
    console.error(err);
    res.status(500).send({
      success: false,
      message: "Server Error",
    });
  }
});

/* =========================
   📄 TEMPLATE API
========================= */
/* =========================
   📄 TEMPLATE API (আপডেটেড)
========================= */
app.post("/api/templates", async (req, res) => {
  try {
    const database = await getDb();
    const templateCollection = database.collection("templates");
    
    const data = {
      schoolId: req.body.schoolId,
      name: req.body.name,
      image: req.body.image,
      width: req.body.width || 1012,
      height: req.body.height || 638,
      orientation: req.body.orientation || "horizontal",
      cardType: req.body.cardType || "front",
      elements: req.body.elements || [], // ✅ এটা নতুন যোগ হয়েছে
      zoom: req.body.zoom || 1,          // ✅ এটা নতুন যোগ হয়েছে
      createdAt: new Date()
    };

    const result = await templateCollection.insertOne(data);
    res.send({ success: true, insertedId: result.insertedId });
  } catch (err) {
    console.error(err);
    res.status(500).send({ success: false, message: "Template Create Failed" });
  }
});


app.get("/api/templates/school/:schoolId", async (req, res) => {
  try {
    const database = await getDb();
    const templateCollection = database.collection("templates");
    
    const result = await templateCollection
      .find({ schoolId: req.params.schoolId })
      .sort({ createdAt: -1 })
      .toArray();
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: "Server Error" });
  }
});

app.get("/api/templates/:id", async (req, res) => {
  try {
    const database = await getDb();
    const templateCollection = database.collection("templates");
    
    const result = await templateCollection.findOne({
      _id: new ObjectId(req.params.id)
    });
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: "Template Not Found" });
  }
});

app.put("/api/templates/:id", async (req, res) => {
  try {
    const database = await getDb();
    const templateCollection = database.collection("templates");
    
    const result = await templateCollection.updateOne(
      { _id: new ObjectId(req.params.id) },
      {
        $set: {
          name: req.body.name,
          image: req.body.image,
          width: req.body.width,
          height: req.body.height,
          orientation: req.body.orientation,
          cardType: req.body.cardType,
          elements: req.body.elements, // ✅ এটা নতুন যোগ হয়েছে
          zoom: req.body.zoom,          // ✅ এটা নতুন যোগ হয়েছে
          updatedAt: new Date()         // ✅ আপডেটের সময় সেভ হচ্ছে
        }
      }
    );
    res.send({ success: true, ...result });
  } catch (err) {
    console.error(err);
    res.status(500).send({ success: false, message: "Update Failed" });
  }
});


app.delete("/api/templates/:id", async (req, res) => {
  try {
    const database = await getDb();
    const templateCollection = database.collection("templates");
    const templateLayoutCollection = database.collection("templateLayouts");
    
    await templateLayoutCollection.deleteMany({ templateId: req.params.id });
    const result = await templateCollection.deleteOne({
      _id: new ObjectId(req.params.id)
    });
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: "Delete Failed" });
  }
});



// ✅ পার্টিকুলার স্টুডেন্টের কাস্টম ডিজাইন সেভ করার API
app.post("/api/student-card-overrides", async (req, res) => {
  try {
    const database = await getDb();
    const collection = database.collection("studentCardOverrides");

    const data = {
      schoolId: req.body.schoolId,
      studentId: req.body.studentId,
      elements: req.body.elements,
      backgroundImage: req.body.backgroundImage,
      canvasWidth: req.body.canvasWidth,
      canvasHeight: req.body.canvasHeight,
      zoom: req.body.zoom || 1,
      name: req.body.name || "Custom Card",
      updatedAt: new Date()
    };

    // আগে থেকে থাকলে আপডেট, না থাকলে নতুন করে সেভ করবে
    const result = await collection.updateOne(
      { studentId: req.body.studentId },
      { $set: data },
      { upsert: true }
    );

    res.send({ success: true, result });
  } catch (err) {
    console.error(err);
    res.status(500).send({ success: false, message: "Failed to save custom card" });
  }
});

// ✅ পার্টিকুলার স্টুডেন্টের কাস্টম ডিজাইন আনার API
app.get("/api/student-card-overrides/:studentId", async (req, res) => {
  try {
    const database = await getDb();
    const collection = database.collection("studentCardOverrides");
    const result = await collection.findOne({ studentId: req.params.studentId });
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: "Server Error" });
  }
});






/* =========================
   🎨 TEMPLATE LAYOUT API
========================= */
app.post("/api/template-layout", async (req, res) => {
  try {
    const database = await getDb();
    const templateLayoutCollection = database.collection("templateLayouts");
    
    const data = {
      templateId: req.body.templateId,
      fields: req.body.fields,
      updatedAt: new Date()
    };
    const result = await templateLayoutCollection.insertOne(data);
    res.send({ success: true, insertedId: result.insertedId });
  } catch (err) {
    console.error(err);
    res.status(500).send({ success: false, message: "Layout Save Failed" });
  }
});

app.get("/api/template-layout/:templateId", async (req, res) => {
  try {
    const database = await getDb();
    const templateLayoutCollection = database.collection("templateLayouts");
    
    const result = await templateLayoutCollection.findOne({
      templateId: req.params.templateId
    });
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: "Layout Not Found" });
  }
});

app.put("/api/template-layout/:templateId", async (req, res) => {
  try {
    const database = await getDb();
    const templateLayoutCollection = database.collection("templateLayouts");
    
    const result = await templateLayoutCollection.updateOne(
      { templateId: req.params.templateId },
      { $set: { fields: req.body.fields, updatedAt: new Date() } },
      { upsert: true }
    );
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: "Update Failed" });
  }
});

app.delete("/api/template-layout/:templateId", async (req, res) => {
  try {
    const database = await getDb();
    const templateLayoutCollection = database.collection("templateLayouts");
    
    const result = await templateLayoutCollection.deleteOne({
      templateId: req.params.templateId
    });
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: "Delete Failed" });
  }
});

/* =========================
   👨‍🎓 STUDENT API
========================= */
app.get("/api/students", async (req, res) => {
  try {
    const database = await getDb();
    const studentCollection = database.collection("students");
    
    const { schoolId } = req.query;
    const query = {};
    if (schoolId) query.schoolId = schoolId;

    const result = await studentCollection
      .find(query)
      .sort({ createdAt: -1 })
      .toArray();
    res.send(result);
  } catch (err) {
    console.error(err);
    res.status(500).send({ message: "Server Error" });
  }
});

app.post("/api/students", async (req, res) => {
  try {
    const database = await getDb();
    const studentCollection = database.collection("students");
    
    const data = { ...req.body, createdAt: new Date() };
    const result = await studentCollection.insertOne(data);
    res.send({ success: true, insertedId: result.insertedId });
  } catch (err) {
    console.error(err);
    res.status(500).send({ success: false, message: "Failed to create student" });
  }
});

app.get("/api/students/school/:schoolId", async (req, res) => {
  try {
    const database = await getDb();
    const studentCollection = database.collection("students");
    
    const result = await studentCollection
      .find({ schoolId: req.params.schoolId })
      .sort({ createdAt: -1 })
      .toArray();
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: "Server Error" });
  }
});

app.get("/api/students/:id", async (req, res) => {
  try {
    const database = await getDb();
    const studentCollection = database.collection("students");
    
    const result = await studentCollection.findOne({
      _id: new ObjectId(req.params.id)
    });
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: "Student Not Found" });
  }
});

app.put("/api/students/:id", async (req, res) => {
  try {
    const database = await getDb();
    const studentCollection = database.collection("students");
    
    const studentId = req.params.id;
    const payload = req.body;

    if (!ObjectId.isValid(studentId)) {
      return res.status(400).send({ message: "Invalid student id" });
    }

    const safePayload = Object.fromEntries(
      Object.entries(payload || {}).filter(([, value]) => value !== undefined)
    );

    const normalizedPayload = Object.keys(safePayload).reduce((acc, key) => {
      const value = safePayload[key];
      if (value === null || value === undefined) return acc;
      if (typeof value === "object" && !Array.isArray(value) && !(value instanceof Date)) {
        acc[key] = JSON.parse(JSON.stringify(value));
      } else {
        acc[key] = value;
      }
      return acc;
    }, {});

    const result = await studentCollection.updateOne(
      { _id: new ObjectId(studentId) },
      { $set: { ...normalizedPayload, updatedAt: new Date() } }
    );

    if (result.matchedCount === 0) {
      return res.status(404).send({ message: "Student not found" });
    }
    res.send({ success: true, result });
  } catch (err) {
    console.error("Student update error:", err);
    res.status(500).send({ message: err.message || "Update Failed" });
  }
});

app.delete("/api/students/:id", async (req, res) => {
  try {
    const database = await getDb();
    const studentCollection = database.collection("students");
    
    const result = await studentCollection.deleteOne({
      _id: new ObjectId(req.params.id)
    });
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: "Delete Failed" });
  }
});



import axios from "axios"; // এটি উপরে থাকতে হবে

/* =========================
   🪄 BACKGROUND REMOVE (REMBG)
========================= */
app.post("/api/remove-bg", upload.single("image"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).send({ success: false, message: "No image provided" });
    }

    const formData = new FormData();
    formData.append("image", req.file.buffer, {
      filename: "image.jpg",
      contentType: req.file.mimetype,
    });

    const response = await axios.post("http://localhost:5000/ai/remove-bg", formData, {
      headers: { "Content-Type": "multipart/form-data" },
      responseType: "arraybuffer",
    });

    res.set({
      "Content-Type": "image/png",
      "Content-Length": response.data.length,
    });
    res.send(response.data);

  } catch (err) {
    console.error("BG Remove Error:", err.message);
    res.status(500).send({ success: false, message: "AI Service Error" });
  }
});





/* =========================
   🏫 SCHOOL API
========================= */
app.get("/api/schools", async (req, res) => {
  try {
    const database = await getDb();
    const schoolCollection = database.collection("schools");
    
    const result = await schoolCollection
      .find()
      .sort({ createdAt: -1 })
      .toArray();
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: "Server error" });
  }
});

app.get("/api/schools/:id", async (req, res) => {
  try {
    const database = await getDb();
    const schoolCollection = database.collection("schools");
    
    const result = await schoolCollection.findOne({
      _id: new ObjectId(req.params.id)
    });
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: "Not found" });
  }
});

app.post("/api/schools", async (req, res) => {
  try {
    const database = await getDb();
    const schoolCollection = database.collection("schools");
    
    const data = { ...req.body, createdAt: new Date() };
    const result = await schoolCollection.insertOne(data);
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: "Failed to create school" });
  }
});

app.put("/api/schools/:id", async (req, res) => {
  try {
    const database = await getDb();
    const schoolCollection = database.collection("schools");
    
    const result = await schoolCollection.updateOne(
      { _id: new ObjectId(req.params.id) },
      {
        $set: {
          schoolName: req.body.schoolName,
          schoolLogo: req.body.schoolLogo,
          headTeacher: req.body.headTeacher,
          pin: req.body.pin,
        }
      }
    );
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: "Update failed" });
  }
});

app.delete("/api/schools/:id", async (req, res) => {
  try {
    const database = await getDb();
    const schoolCollection = database.collection("schools");
    
    const result = await schoolCollection.deleteOne({
      _id: new ObjectId(req.params.id)
    });
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: "Delete failed" });
  }
});

app.get("/", (req, res) => {
  res.send("ID Card API Running");
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});



// ✅ CRITICAL: Export the app for Vercel
export default app;