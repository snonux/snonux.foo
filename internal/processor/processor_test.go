package processor

import (
	"context"
	"fmt"
	"html"
	"image"
	"image/png"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"testing"
	"time"

	"git.buetow.org/snonux.foo/internal/config"
	"git.buetow.org/snonux.foo/internal/post"
)

var ctx = context.Background() //nolint:gochecknoglobals // test-only top-level helper used by every test in the file

func TestRun_processesTxt(t *testing.T) {
	t.Parallel()

	in := t.TempDir()
	out := t.TempDir()
	if err := os.WriteFile(filepath.Join(in, "note.txt"), []byte("Hello world"), 0o644); err != nil {
		t.Fatal(err)
	}

	cfg := &config.Config{InputDir: in, OutputDir: out, BaseURL: "https://x.test"}
	n, err := Run(ctx, cfg)
	if err != nil {
		t.Fatalf("Run: %v", err)
	}
	if n != 1 {
		t.Fatalf("processed count = %d; want 1", n)
	}

	entries, err := os.ReadDir(filepath.Join(out, "posts"))
	if err != nil || len(entries) != 1 {
		t.Fatalf("posts dir: %v entries=%v", err, entries)
	}
	postDir := filepath.Join(out, "posts", entries[0].Name())
	p, err := post.Load(postDir)
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if p.PostType != post.TypeText {
		t.Fatalf("type %v", p.PostType)
	}
	if _, err := os.ReadFile(filepath.Join(in, "note.txt")); !os.IsNotExist(err) {
		t.Fatal("source should be removed")
	}
}

func TestRun_unsupportedExt(t *testing.T) {
	t.Parallel()

	in := t.TempDir()
	out := t.TempDir()
	if err := os.WriteFile(filepath.Join(in, "x.bin"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}

	_, err := Run(ctx, &config.Config{InputDir: in, OutputDir: out, BaseURL: "https://x"})
	if err == nil {
		t.Fatal("expected error")
	}
}

func TestRun_readInputDirFails(t *testing.T) {
	t.Parallel()

	_, err := Run(ctx, &config.Config{InputDir: "/nonexistent/inbox/xyz", OutputDir: t.TempDir(), BaseURL: "https://x"})
	if err == nil {
		t.Fatal("expected error")
	}
}

func TestRun_png(t *testing.T) {
	t.Parallel()

	in := t.TempDir()
	out := t.TempDir()
	pngPath := filepath.Join(in, "shot.png")
	f, err := os.Create(pngPath)
	if err != nil {
		t.Fatal(err)
	}
	img := image.NewRGBA(image.Rect(0, 0, 4, 4))
	if err := png.Encode(f, img); err != nil {
		f.Close()
		t.Fatal(err)
	}
	f.Close()

	n, err := Run(ctx, &config.Config{InputDir: in, OutputDir: out, BaseURL: "https://x"})
	if err != nil {
		t.Fatalf("Run: %v", err)
	}
	if n != 1 {
		t.Fatalf("n=%d", n)
	}
}

func TestRun_mp3(t *testing.T) {
	t.Parallel()

	in := t.TempDir()
	out := t.TempDir()
	if err := os.WriteFile(filepath.Join(in, "clip.mp3"), []byte("fake-mp3-bytes"), 0o644); err != nil {
		t.Fatal(err)
	}

	n, err := Run(ctx, &config.Config{InputDir: in, OutputDir: out, BaseURL: "https://x"})
	if err != nil {
		t.Fatalf("Run: %v", err)
	}
	if n != 1 {
		t.Fatalf("n=%d", n)
	}
}

func TestRun_markdown(t *testing.T) {
	t.Parallel()

	in := t.TempDir()
	out := t.TempDir()
	if err := os.WriteFile(filepath.Join(in, "x.md"), []byte("# Hi\n\n**bold**"), 0o644); err != nil {
		t.Fatal(err)
	}

	n, err := Run(ctx, &config.Config{InputDir: in, OutputDir: out, BaseURL: "https://x"})
	if err != nil {
		t.Fatalf("Run: %v", err)
	}
	if n != 1 {
		t.Fatalf("n=%d", n)
	}

	entries, _ := os.ReadDir(filepath.Join(out, "posts"))
	p, err := post.Load(filepath.Join(out, "posts", entries[0].Name()))
	if err != nil {
		t.Fatal(err)
	}
	if p.PostType != post.TypeMarkdown {
		t.Fatalf("got %v", p.PostType)
	}
}

func TestUniqueID_new(t *testing.T) {
	t.Parallel()

	postsDir := t.TempDir()
	id, err := uniqueID(postsDir, time.Now().UTC())
	if err != nil {
		t.Fatalf("uniqueID: %v", err)
	}
	if id == "" {
		t.Fatal("expected non-empty id")
	}
}

func TestUniqueID_collision(t *testing.T) {
	t.Parallel()

	postsDir := t.TempDir()
	now := time.Now().UTC()

	// Pre-create the first expected directory so uniqueID must pick the next suffix.
	firstID := post.NewID(now, 0)
	if err := os.MkdirAll(filepath.Join(postsDir, firstID), 0o755); err != nil {
		t.Fatal(err)
	}

	id, err := uniqueID(postsDir, now)
	if err != nil {
		t.Fatalf("uniqueID: %v", err)
	}
	if id == firstID {
		t.Fatalf("expected different id, got %q", id)
	}
}

func TestUniqueID_statError(t *testing.T) {
	t.Parallel()

	// Create a postsDir and remove read permission so Stat fails with
	// a permission error rather than IsNotExist.
	postsDir := t.TempDir()
	if err := os.Chmod(postsDir, 0o000); err != nil {
		t.Fatal(err)
	}
	defer os.Chmod(postsDir, 0o755) // restore for cleanup

	_, err := uniqueID(postsDir, time.Now().UTC())
	if err == nil {
		t.Fatal("expected error when stat fails")
	}
}

func TestRun_markdownWithLocalImage(t *testing.T) {
	t.Parallel()

	in := t.TempDir()
	out := t.TempDir()
	pngPath := filepath.Join(in, "embed.png")
	f, err := os.Create(pngPath)
	if err != nil {
		t.Fatal(err)
	}
	if err := png.Encode(f, image.NewRGBA(image.Rect(0, 0, 2, 2))); err != nil {
		f.Close()
		t.Fatal(err)
	}
	f.Close()

	md := `![x](embed.png)
text`
	if err := os.WriteFile(filepath.Join(in, "post.md"), []byte(md), 0o644); err != nil {
		t.Fatal(err)
	}

	n, err := Run(ctx, &config.Config{InputDir: in, OutputDir: out, BaseURL: "https://x"})
	if err != nil {
		t.Fatalf("Run: %v", err)
	}
	if n != 1 {
		t.Fatalf("n=%d", n)
	}

	entries, _ := os.ReadDir(filepath.Join(out, "posts"))
	pdir := filepath.Join(out, "posts", entries[0].Name())
	p, err := post.Load(pdir)
	if err != nil {
		t.Fatal(err)
	}
	if len(p.Assets) < 1 {
		t.Fatalf("want assets, got %+v", p.Assets)
	}
	if _, err := os.Stat(filepath.Join(pdir, "embed.png")); err != nil {
		t.Fatal(err)
	}
}

// A filename is literal, but the src naming it is a URL in an HTML attribute.
// Decoded as a browser does it, a local src must lead to the copied image.
func TestRun_markdownImageSrcResolves(t *testing.T) {
	t.Parallel()

	srcPattern := regexp.MustCompile(`src="([^"]*)"`)
	for _, name := range []string{"now&later.jpg", "Q&amp;A.jpg", "a<b>.jpg", "größe.jpg", "shot%20#1.jpg"} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			in, out := t.TempDir(), t.TempDir()
			md := fmt.Sprintf(`![md](%[1]s) <img src="%[1]s"> ![remote](https://example.org/%[1]s)`, name)
			for file, content := range map[string]string{"post.md": md, name: "image bytes"} {
				if err := os.WriteFile(filepath.Join(in, file), []byte(content), 0o644); err != nil {
					t.Fatal(err)
				}
			}
			now := time.Date(2026, 12, 24, 10, 0, 0, 0, time.UTC)
			if n, err := runAt(ctx, &config.Config{InputDir: in, OutputDir: out}, now); err != nil || n != 1 {
				t.Fatalf("n=%d err=%v; want n=1", n, err)
			}
			p, err := post.Load(filepath.Join(out, "posts", post.NewID(now, 0)))
			if err != nil {
				t.Fatal(err)
			}

			srcs := srcPattern.FindAllStringSubmatch(p.Content, -1)
			if len(srcs) != 3 || !strings.HasPrefix(srcs[2][1], "https://example.org/") {
				t.Fatalf("content = %q; want two local images and the remote one untouched", p.Content)
			}
			for _, src := range srcs[:2] {
				u, err := url.Parse(html.UnescapeString(src[1]))
				if err != nil {
					t.Fatal(err)
				}
				if data, err := os.ReadFile(filepath.Join(out, u.Path)); string(data) != "image bytes" {
					t.Errorf("src %q does not lead to the copied image: %v", src[1], err)
				}
			}
		})
	}
}

func TestRun_twoMarkdownsClaimingSameImageFails(t *testing.T) {
	t.Parallel()

	in := t.TempDir()
	out := t.TempDir()

	// Shared image in the inbox.
	pngPath := filepath.Join(in, "pic.png")
	f, err := os.Create(pngPath)
	if err != nil {
		t.Fatal(err)
	}
	if err := png.Encode(f, image.NewRGBA(image.Rect(0, 0, 2, 2))); err != nil {
		f.Close()
		t.Fatal(err)
	}
	f.Close()

	// Two markdown files both reference the same image.
	if err := os.WriteFile(filepath.Join(in, "a.md"), []byte("![a](pic.png)\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(in, "b.md"), []byte("![b](pic.png)\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	_, err = Run(ctx, &config.Config{InputDir: in, OutputDir: out, BaseURL: "https://x"})
	if err == nil {
		t.Fatal("expected error when two markdowns claim the same image")
	}
	if !strings.Contains(err.Error(), "pic.png") {
		t.Fatalf("error should mention the conflicting image, got: %v", err)
	}

	// Verify that no post directories were created and no source files deleted.
	entries, _ := os.ReadDir(filepath.Join(out, "posts"))
	if len(entries) != 0 {
		t.Fatalf("expected no posts created, got %d", len(entries))
	}
	for _, name := range []string{"pic.png", "a.md", "b.md"} {
		if _, err := os.Stat(filepath.Join(in, name)); err != nil {
			t.Fatalf("source %s should still exist: %v", name, err)
		}
	}
}

func TestRun_duplicateImageClaimsInSameMarkdownAllowed(t *testing.T) {
	t.Parallel()

	in := t.TempDir()
	out := t.TempDir()

	pngPath := filepath.Join(in, "pic.png")
	f, err := os.Create(pngPath)
	if err != nil {
		t.Fatal(err)
	}
	if err := png.Encode(f, image.NewRGBA(image.Rect(0, 0, 2, 2))); err != nil {
		f.Close()
		t.Fatal(err)
	}
	f.Close()

	// Same markdown references the same image twice — should not be treated as a conflict.
	md := "![first](pic.png)\n![second](pic.png)\n"
	if err := os.WriteFile(filepath.Join(in, "post.md"), []byte(md), 0o644); err != nil {
		t.Fatal(err)
	}

	n, err := Run(ctx, &config.Config{InputDir: in, OutputDir: out, BaseURL: "https://x"})
	if err != nil {
		t.Fatalf("Run: %v", err)
	}
	if n != 1 {
		t.Fatalf("n=%d; want 1", n)
	}
}

func TestRun_markdownWithLocalImage_removeFails(t *testing.T) {
	t.Parallel()
	if runtime.GOOS == "windows" {
		t.Skip("chmod does not reliably deny removal on Windows")
	}

	in := t.TempDir()
	out := t.TempDir()

	pngPath := filepath.Join(in, "embed.png")
	f, err := os.Create(pngPath)
	if err != nil {
		t.Fatal(err)
	}
	if err := png.Encode(f, image.NewRGBA(image.Rect(0, 0, 2, 2))); err != nil {
		f.Close()
		t.Fatal(err)
	}
	f.Close()

	md := `![x](embed.png)
text`
	if err := os.WriteFile(filepath.Join(in, "post.md"), []byte(md), 0o644); err != nil {
		t.Fatal(err)
	}

	// Remove write permission from the inbox so os.Remove on the extra fails.
	if err := os.Chmod(in, 0o555); err != nil {
		t.Fatal(err)
	}
	defer os.Chmod(in, 0o755) // restore for cleanup

	_, err = Run(ctx, &config.Config{InputDir: in, OutputDir: out, BaseURL: "https://x"})
	if err == nil {
		t.Fatal("expected error when inbox extra removal fails")
	}
	if !strings.Contains(err.Error(), "embed.png") {
		t.Fatalf("error should mention embed.png, got: %v", err)
	}

	// Ensure nothing was persisted: post directory should have been rolled back.
	entries, _ := os.ReadDir(filepath.Join(out, "posts"))
	if len(entries) != 0 {
		t.Fatalf("expected no posts after rollback, got %d", len(entries))
	}

	// Source files should still be in the inbox.
	for _, name := range []string{"post.md", "embed.png"} {
		if _, err := os.Stat(filepath.Join(in, name)); err != nil {
			t.Fatalf("source %s should still exist: %v", name, err)
		}
	}
}

// TestRun_txtSourceRemoveFails_rollsBackPost pins the rollback promised by the
// package comment: when the inbox source itself cannot be deleted, the post
// directory written for it must be removed again. Otherwise the run reports a
// failure, the post stays published, and the next run publishes the same
// inbox file a second time.
func TestRun_txtSourceRemoveFails_rollsBackPost(t *testing.T) {
	t.Parallel()
	if runtime.GOOS == "windows" {
		t.Skip("chmod does not reliably deny removal on Windows")
	}
	if os.Geteuid() == 0 {
		t.Skip("root ignores the read-only inbox, so the delete would not fail")
	}

	in := t.TempDir()
	out := t.TempDir()
	if err := os.WriteFile(filepath.Join(in, "note.txt"), []byte("Hello world"), 0o644); err != nil {
		t.Fatal(err)
	}

	// Read-only inbox: the post is built, but os.Remove on the source fails.
	if err := os.Chmod(in, 0o555); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(in, 0o755) }) // let TempDir cleanup delete it

	n, err := Run(ctx, &config.Config{InputDir: in, OutputDir: out, BaseURL: "https://x"})
	if err == nil {
		t.Fatal("expected error when the inbox source cannot be removed")
	}
	if n != 0 {
		t.Fatalf("committed count = %d, want 0", n)
	}
	if !strings.Contains(err.Error(), "note.txt") {
		t.Fatalf("error should mention note.txt, got: %v", err)
	}

	entries, _ := os.ReadDir(filepath.Join(out, "posts"))
	if len(entries) != 0 {
		t.Fatalf("expected no posts after rollback, got %d", len(entries))
	}
	if _, err := os.Stat(filepath.Join(in, "note.txt")); err != nil {
		t.Fatalf("source note.txt should still exist: %v", err)
	}
}

// failRemoving returns a remover that behaves like os.Remove except for the
// named base file, whose delete fails. It lets a test fail a later delete
// after earlier ones in the same inbox directory succeeded.
func failRemoving(base string) func(string) error {
	return func(path string) error {
		if filepath.Base(path) == base {
			return &os.PathError{Op: "remove", Path: path, Err: os.ErrPermission}
		}
		return os.Remove(path)
	}
}

// setupMarkdownCommit lays out what Commit leaves behind for a markdown post:
// post.md plus two claimed images in the inbox, and byte-identical copies of
// the images in the post directory.
func setupMarkdownCommit(t *testing.T) (in, postDir string, extras []string) {
	t.Helper()
	in = t.TempDir()
	postDir = t.TempDir()
	if err := os.WriteFile(filepath.Join(in, "post.md"), []byte("![a](a.png) ![b](b.png)"), 0o644); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"a.png", "b.png"} {
		data := []byte("image bytes of " + name)
		for _, dir := range []string{in, postDir} {
			if err := os.WriteFile(filepath.Join(dir, name), data, 0o644); err != nil {
				t.Fatal(err)
			}
		}
		extras = append(extras, filepath.Join(in, name))
	}
	return in, postDir, extras
}

// TestRemoveInboxFiles_restoresExtrasWhenLaterDeleteFails pins the rollback of
// the inbox side: when the source (or a later extra) cannot be deleted, every
// image already deleted must be put back, so the caller can drop the post and
// the next run finds the inbox exactly as before instead of a .md whose images
// are gone.
func TestRemoveInboxFiles_restoresExtrasWhenLaterDeleteFails(t *testing.T) {
	t.Parallel()
	for _, failing := range []string{"post.md", "b.png"} {
		in, postDir, extras := setupMarkdownCommit(t)
		keep, err := removeInboxFiles(filepath.Join(in, "post.md"), extras, postDir, failRemoving(failing))
		if err == nil {
			t.Fatalf("fail %s: expected an error", failing)
		}
		if keep {
			t.Fatalf("fail %s: keepPostDir = true, want false after a clean restore", failing)
		}
		for _, name := range []string{"post.md", "a.png", "b.png"} {
			if _, err := os.Stat(filepath.Join(in, name)); err != nil {
				t.Fatalf("fail %s: %s should be back in the inbox: %v", failing, name, err)
			}
		}
		got, _ := os.ReadFile(filepath.Join(in, "a.png"))
		if string(got) != "image bytes of a.png" {
			t.Fatalf("fail %s: restored a.png = %q", failing, got)
		}
	}
}

// TestRemoveInboxFiles_keepsPostDirWhenRestoreFails covers the last resort:
// if a deleted image cannot be copied back, the post directory holds its only
// copy, so the caller is told not to remove it.
func TestRemoveInboxFiles_keepsPostDirWhenRestoreFails(t *testing.T) {
	t.Parallel()
	in, postDir, extras := setupMarkdownCommit(t)
	// Lose the post-dir copy of a.png so restoring it cannot succeed.
	if err := os.Remove(filepath.Join(postDir, "a.png")); err != nil {
		t.Fatal(err)
	}
	keep, err := removeInboxFiles(filepath.Join(in, "post.md"), extras, postDir, failRemoving("post.md"))
	if err == nil || !keep {
		t.Fatalf("keepPostDir=%v err=%v, want true and an error", keep, err)
	}
	if !strings.Contains(err.Error(), "a.png") {
		t.Fatalf("error should name the image that could not be restored: %v", err)
	}
}

// TestRemoveInboxFiles_success deletes the deduplicated extras and the source.
func TestRemoveInboxFiles_success(t *testing.T) {
	t.Parallel()
	in, postDir, extras := setupMarkdownCommit(t)
	extras = append(extras, extras[0]) // duplicate reference
	keep, err := removeInboxFiles(filepath.Join(in, "post.md"), extras, postDir, os.Remove)
	if err != nil || keep {
		t.Fatalf("keepPostDir=%v err=%v, want false and nil", keep, err)
	}
	left, _ := os.ReadDir(in)
	if len(left) != 0 {
		t.Fatalf("inbox should be empty, has %d entries", len(left))
	}
}

// closeFailWriter accepts every write but fails on Close, like a file whose
// buffered data cannot be flushed.
type closeFailWriter struct{ strings.Builder }

func (*closeFailWriter) Close() error { return os.ErrClosed }

// TestCopyAndClose_reportsCloseError pins that a failed Close of the copy is
// an error: restoreInboxExtras trusts copyFile to say whether a restored inbox
// image is complete before the post directory (its other copy) is removed.
func TestCopyAndClose_reportsCloseError(t *testing.T) {
	t.Parallel()
	w := &closeFailWriter{}
	err := copyAndClose(w, strings.NewReader("image bytes"), "src.png", "dst.png")
	if err == nil {
		t.Fatal("expected the Close error to be returned")
	}
	if !strings.Contains(err.Error(), "dst.png") {
		t.Fatalf("error should name the destination: %v", err)
	}
	if w.String() != "image bytes" {
		t.Fatalf("copied %q, want all bytes", w.String())
	}
}
