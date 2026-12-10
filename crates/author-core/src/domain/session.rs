//! Sessões de trabalho em um projeto: o aviso de encerramento inesperado.
//!
//! Ao abrir um projeto, o núcleo marca a sessão como aberta; ao fechar, tira
//! a marca. Se a marca ainda está lá na abertura seguinte, a sessão anterior
//! não terminou normalmente (queda de energia, processo encerrado à força).
//! O aviso diz quais textos foram salvos naquela sessão e quando: o que foi
//! confirmado como salvo está no banco; o que não chegou a ser salvo não tem
//! como ser recuperado.

use serde::Serialize;

use crate::domain::manuscript::NodeKind;

/// A sessão anterior que não foi encerrada normalmente.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PreviousSession {
    pub started_at: String,
    /// Textos salvos durante aquela sessão, do mais recente para o mais antigo.
    pub changed_texts: Vec<ChangedText>,
}

/// Um texto salvo durante a sessão interrompida.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ChangedText {
    pub node_id: String,
    pub book_id: String,
    pub book_title: String,
    pub kind: NodeKind,
    pub title: String,
    /// Último salvamento confirmado.
    pub saved_at: String,
}
