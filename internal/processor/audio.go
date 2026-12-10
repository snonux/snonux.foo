package processor

import (
	"fmt"
	"io"
	"os"
	"path/filepath"
	"time"

	"git.buetow.org/snonux.foo/internal/post"
)

type audioBuilder struct{}

func (audioBuilder) Plan(srcPath string, ext string) (postPlan, error) {
	plan := postPlan{srcPath: srcPath, ext: ext}
	if err := validateAudio(srcPath); err != nil {
		return postPlan{}, err
	}
	return plan, nil
}

func (audioBuilder) Commit(plan postPlan, postDir string, id string, now time.Time) (*post.Post, []string, error) {
	outName := filepath.Base(plan.srcPath)
	dst := filepath.Join(postDir, outName)
	if err := copyFile(plan.srcPath, dst); err != nil {
		return nil, nil, err
	}
	src := fmt.Sprintf("posts/%s/%s", id, outName)
	html := fmt.Sprintf(
		`<audio controls class="post-audio"><source src="%s" type="audio/mpeg">Your browser does not support audio.</audio>`,
		src,
	)
	p := &post.Post{
		ID:        id,
		Timestamp: now,
		PostType:  post.TypeAudio,
		Content:   html,
		Assets:    []string{outName},
	}
	return p, nil, nil
}

func init() {
	register(".mp3", audioBuilder{})
}

// validateAudio confirms the audio source file exists and is readable.
func validateAudio(srcPath string) error {
	f, err := os.Open(srcPath)
	if err != nil {
		return fmt.Errorf("open audio %s: %w", srcPath, err)
	}
	return f.Close()
}

// copyFile copies the file at src to dst, creating dst if it does not exist.
func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return fmt.Errorf("open source %s: %w", src, err)
	}
	defer in.Close()

	out, err := os.Create(dst)
	if err != nil {
		return fmt.Errorf("create dest %s: %w", dst, err)
	}
	return copyAndClose(out, in, src, dst)
}

// copyAndClose copies in to out and closes out. The Close error is returned,
// not dropped: data a file system buffers can still fail to land on Close, and
// callers (restoreInboxExtras in particular) rely on a nil error meaning the
// copy is complete. Split from copyFile so tests can hand in a writer whose
// Close fails.
func copyAndClose(out io.WriteCloser, in io.Reader, src, dst string) error {
	if _, err := io.Copy(out, in); err != nil {
		_ = out.Close() // the copy error is the one worth reporting
		return fmt.Errorf("copy %s → %s: %w", src, dst, err)
	}
	if err := out.Close(); err != nil {
		return fmt.Errorf("close dest %s: %w", dst, err)
	}
	return nil
}
