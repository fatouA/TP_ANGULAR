import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    trackId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Track",
      required: true,
    },
  },
  { timestamps: true },
);

schema.index({ userId: 1, trackId: 1 }, { unique: true });

export const Favorite = mongoose.model("Favorite", schema);
