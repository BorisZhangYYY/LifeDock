package test

import (
	"bytes"
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/usememos/memos/core/memoarchive"
	v1pb "github.com/usememos/memos/proto/gen/api/v1"
	"github.com/usememos/memos/store"
)

func TestImportMemoArchiveManagedImageReferences(t *testing.T) {
	const memoUID, existingUID, freshUID = "attachment-test", "existing-file", "fresh-image"
	for _, tc := range []struct {
		name, content        string
		replace, wantSuccess bool
	}{
		{name: "create failure preserves reused file", content: "![missing](/file/attachments/missing-image)"},
		{name: "replace validates new content", replace: true, content: "![missing](/file/attachments/missing-image)"},
		{name: "replace can use newly imported image", replace: true, wantSuccess: true, content: "![okay](/file/attachments/fresh-image)"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ts := NewTestService(t)
			defer ts.Cleanup()
			ctx := context.Background()
			user, err := ts.CreateRegularUser(ctx, "archive-test")
			require.NoError(t, err)
			userCtx := ts.CreateUserContext(ctx, user.ID)
			existing := []byte("preexisting file data")
			_, err = ts.Service.CreateAttachment(userCtx, &v1pb.CreateAttachmentRequest{
				AttachmentId: existingUID,
				Attachment:   &v1pb.Attachment{Filename: "keep.bin", Type: "application/octet-stream", Content: existing},
			})
			require.NoError(t, err)
			policy := v1pb.ImportMemosRequest_SKIP
			if tc.replace {
				policy = v1pb.ImportMemosRequest_REPLACE
				_, err := ts.Service.CreateMemo(userCtx, &v1pb.CreateMemoRequest{
					MemoId: memoUID, Memo: &v1pb.Memo{Content: "Original content", Visibility: v1pb.Visibility_PRIVATE},
				})
				require.NoError(t, err)
			}

			var buf bytes.Buffer
			const stamp = "2026-04-01T00:00:00Z"
			w := memoarchive.NewWriter(&buf, mustTime(t, stamp))
			require.NoError(t, w.WriteManifest(&memoarchive.Manifest{
				Format: memoarchive.Format, FormatVersion: memoarchive.FormatVersion,
				Generator: memoarchive.Generator{Name: "test", Version: "1"}, ExportTime: stamp,
				Scope: memoarchive.Scope{Kind: memoarchive.ScopeKindUser, User: &memoarchive.ScopeUser{Username: user.Username}},
			}))
			record := &memoarchive.Memo{
				UID: memoUID, Creator: user.Username, CreateTime: stamp, UpdateTime: stamp,
				State: "NORMAL", Visibility: "PRIVATE", ContentPath: memoarchive.ContentPath(memoUID),
			}
			add := func(uid, filename, mime string, content []byte) {
				path := memoarchive.AttachmentPath(uid, filename)
				digest, size, err := w.WriteAttachment(path, bytes.NewReader(content))
				require.NoError(t, err)
				record.Attachments = append(record.Attachments, memoarchive.Attachment{
					UID: uid, Filename: filename, Type: mime, Size: size, SHA256: digest, Path: path, CreateTime: stamp,
				})
			}
			add(existingUID, "keep.bin", "application/octet-stream", existing)
			add(freshUID, "fresh.png", "image/png", []byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4})
			require.NoError(t, w.WriteMemo(record, []byte(tc.content)))
			require.NoError(t, w.Close())

			report, err := ts.Service.ImportMemoArchive(userCtx, user, readArchive(t, buf.Bytes()), policy)
			require.NoError(t, err)
			memoID, oldID, newID := memoUID, existingUID, freshUID
			memo, err := ts.Store.GetMemo(ctx, &store.FindMemo{UID: &memoID})
			require.NoError(t, err)
			if tc.wantSuccess {
				require.Equal(t, int32(1), report.Updated, "%v", report.Failures)
				require.NotNil(t, memo)
				require.Equal(t, tc.content, memo.Content)
				attachments, err := ts.Store.ListAttachments(ctx, &store.FindAttachment{MemoID: &memo.ID})
				require.NoError(t, err)
				require.Len(t, attachments, 2)
				return
			}
			require.Equal(t, int32(1), report.Failed, "%v", report.Failures)
			require.Len(t, report.Failures, 1)
			require.Contains(t, report.Failures[0].Message, "missing-image")
			if tc.replace {
				require.NotNil(t, memo)
				require.Equal(t, "Original content", memo.Content)
			} else {
				require.Nil(t, memo)
			}
			kept, err := ts.Store.GetAttachment(ctx, &store.FindAttachment{UID: &oldID})
			require.NoError(t, err)
			require.NotNil(t, kept, "existing unused attachment must not be deleted")
			require.Nil(t, kept.MemoID)
			fresh, err := ts.Store.GetAttachment(ctx, &store.FindAttachment{UID: &newID})
			require.NoError(t, err)
			require.Nil(t, fresh, "only the newly created attachment must be cleaned up")
		})
	}
}
