-- AlterTable
ALTER TABLE "UserPreference" ADD COLUMN     "debounceMs" INTEGER NOT NULL DEFAULT 800,
ADD COLUMN     "groqApiKeyEncrypted" TEXT,
ADD COLUMN     "groqApiKeyIv" TEXT,
ADD COLUMN     "showInlineHighlights" BOOLEAN NOT NULL DEFAULT true;
