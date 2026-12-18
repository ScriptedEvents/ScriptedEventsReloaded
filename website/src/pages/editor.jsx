import React from 'react';
import Layout from '@theme/Layout';
import useBaseUrl from '@docusaurus/useBaseUrl';
import styles from './editor.module.css';

export default function BlocksEditor() {
  const editorUrl = useBaseUrl('/ser-blocks/');
  return (
    <Layout
      title="SER Blocks"
      description="Build a beginner SER script visually in your browser."
      noFooter
    >
      <main className={styles.page}>
        <iframe
          className={styles.frame}
          src={editorUrl}
          title="SER Blocks visual script editor"
          allow="clipboard-write"
        />
      </main>
    </Layout>
  );
}
