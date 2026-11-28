import ImageKit from "imagekit";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB
const ALLOWED_VIDEO_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-m4v",
  "video/ogg",
]);

function getImageKitInstance() {
  if (!process.env.IMAGEKIT_PUBLIC_KEY || !process.env.IMAGEKIT_PRIVATE_KEY || !process.env.IMAGEKIT_URL_ENDPOINT) {
    return null;
  }
  return new ImageKit({
    publicKey: process.env.IMAGEKIT_PUBLIC_KEY,
    privateKey: process.env.IMAGEKIT_PRIVATE_KEY,
    urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT,
  });
}

function isAuthorizedAdmin(req: NextRequest): boolean {
  const adminKey = req.headers.get("x-admin-key");
  const expectedPasscode = process.env.ADMIN_PASSCODE || "Kf$W8Dx0UaSf0shubham@93";
  return Boolean(adminKey && expectedPasscode && adminKey === expectedPasscode);
}

/**
 * Returns signed ImageKit authentication parameters for direct client-side uploads.
 * This allows large promotional videos (>4.5MB) to upload directly to ImageKit
 * without hitting serverless function payload limits.
 */
export async function GET(req: NextRequest) {
  if (!isAuthorizedAdmin(req)) {
    return NextResponse.json({ error: "Unauthorized: Invalid admin key" }, { status: 401 });
  }

  const imagekit = getImageKitInstance();
  if (!imagekit) {
    return NextResponse.json({ error: "ImageKit credentials are not configured" }, { status: 500 });
  }

  const authParams = imagekit.getAuthenticationParameters();
  return NextResponse.json({
    ...authParams,
    publicKey: process.env.IMAGEKIT_PUBLIC_KEY,
    urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT,
    folder: "/android-apps",
  });
}

export async function POST(req: Request) {
  try {
    const imagekit = getImageKitInstance();
    if (!imagekit) {
      return NextResponse.json({ error: "ImageKit credentials are not configured" }, { status: 500 });
    }

    const formData = await req.formData();
    const file = formData.get("file") as File;
    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const isVideo =
      ALLOWED_VIDEO_TYPES.has(file.type) ||
      /\.(mp4|webm|mov|m4v|ogv|ogg)$/i.test(file.name);
    const isImage =
      file.type.startsWith("image/") ||
      /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(file.name);

    if (!isVideo && !isImage) {
      return NextResponse.json(
        { error: "Unsupported file type. Upload an image (PNG, JPG, WebP, SVG) or video (MP4, WebM, MOV)." },
        { status: 400 }
      );
    }

    const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
    if (file.size > maxBytes) {
      return NextResponse.json(
        { error: `File exceeds maximum allowed size (${isVideo ? "100 MB" : "15 MB"}).` },
        { status: 413 }
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    const uploadResponse = await imagekit.upload({
      file: buffer,
      fileName: file.name.replace(/[^a-zA-Z0-9.-]/g, "_"),
      folder: "/android-apps",
      useUniqueFileName: true,
    });

    return NextResponse.json({
      url: uploadResponse.url,
      fileId: uploadResponse.fileId,
      name: uploadResponse.name,
      fileType: isVideo ? "video" : "image",
      size: file.size,
    });
  } catch (error: any) {
    console.error("ImageKit upload error:", error);
    return NextResponse.json({ error: error.message || "Failed to upload file" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const imagekit = getImageKitInstance();
    if (!imagekit) {
      return NextResponse.json({ error: "ImageKit credentials are not configured" }, { status: 500 });
    }

    const { searchParams } = new URL(req.url);
    let fileId = searchParams.get("fileId");
    let url = searchParams.get("url");
    let urls: string[] = [];

    if (req.headers.get("content-type")?.includes("application/json")) {
      try {
        const body = await req.json();
        fileId = body.fileId || fileId;
        url = body.url || url;
        if (Array.isArray(body.urls)) {
          urls = body.urls;
        }
      } catch {
        // ignore json parse error
      }
    }

    if (url && !urls.includes(url)) {
      urls.push(url);
    }

    // Direct deletion by fileId
    if (fileId) {
      try {
        await imagekit.deleteFile(fileId);
        return NextResponse.json({ success: true, message: `Deleted file ${fileId}` });
      } catch (err: any) {
        console.warn("Direct fileId delete failed:", err?.message);
      }
    }

    // Deletion by image URL(s)
    if (urls.length > 0) {
      const deletedCount: number[] = [];

      for (const targetUrl of urls) {
        if (!targetUrl || typeof targetUrl !== "string") continue;

        let fileName = "";
        try {
          const parsed = new URL(targetUrl);
          const parts = parsed.pathname.split("/").filter(Boolean);
          fileName = parts[parts.length - 1] || "";
        } catch {
          fileName = targetUrl.split("/").pop() || "";
        }

        if (fileName) {
          try {
            // Search by filename in ImageKit
            const files = await imagekit.listFiles({
              searchQuery: `name = "${fileName}"`,
            });

            if (files && Array.isArray(files) && files.length > 0) {
              for (const f of files as any[]) {
                if (f && f.fileId) {
                  await imagekit.deleteFile(f.fileId);
                  deletedCount.push(1);
                }
              }
            } else {
              // Fallback: list folder /android-apps
              const folderFiles = await imagekit.listFiles({
                path: "/android-apps",
              });
              if (Array.isArray(folderFiles)) {
                const found = (folderFiles as any[]).filter(
                  (f: any) => f && (f.name === fileName || (f.url && f.url === targetUrl))
                );
                for (const f of found) {
                  if (f && f.fileId) {
                    await imagekit.deleteFile(f.fileId);
                    deletedCount.push(1);
                  }
                }
              }
            }
          } catch (delError: any) {
            console.warn(`Could not delete ${fileName} from ImageKit:`, delError?.message);
          }
        }
      }

      return NextResponse.json({
        success: true,
        message: `Processed deletion for ${urls.length} item(s)`,
      });
    }

    return NextResponse.json({ error: "No fileId or url provided for deletion" }, { status: 400 });
  } catch (error: any) {
    console.error("ImageKit delete error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to delete file from ImageKit" },
      { status: 500 }
    );
  }
}

