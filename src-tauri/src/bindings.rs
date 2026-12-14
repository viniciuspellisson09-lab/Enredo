//! Contrato tipado: gera `src/shared/api/bindings.ts` a partir dos tipos Rust.
//!
//! O teste falha quando o arquivo versionado difere do que os tipos atuais
//! geram, o que impede a interface de compilar contra um contrato antigo.
//! Para regenerar: `pnpm bindings:write`.

use std::path::{Path, PathBuf};

use author_core::ErrorCode;
use author_core::application::diagnostics::DatabaseDiagnostics;
use author_core::domain::ai::{AiSettings, AiTest, ProviderKind};
use author_core::domain::ai_context::{ContextRequest, ContextReview, ContextSource, SourceReason};
use author_core::domain::ai_writing::{AiConversation, AiTurn, WritingMode, WritingRequest};
use author_core::domain::asset::{
    AssetDetails, AssetFields, AssetFolder, AssetGroup, AssetSummary, AssetTrashItem,
    EntityAttachments, ImportReport, NoteRef, RejectReason, RejectedFile,
};
use author_core::domain::backup::{BackupCheck, BackupEntry, BackupKind, BackupProblem};
use author_core::domain::calendar::{
    Calendar, CalendarDraft, CalendarEra, CalendarMonth, DateParts, DatePrecision, LeapRule,
};
use author_core::domain::canon::{
    CanonFact, CanonLabel, CanonStatus, ContinuityIssue, Evidence, Finding, Proposal,
};
use author_core::domain::comment::{Comment, CommentKind, NewComment};
use author_core::domain::document::{DocumentSaved, TextDocument};
use author_core::domain::editorial::{EditorialFocus, EditorialItem, EditorialReport};
use author_core::domain::manuscript::{
    Book, BookDetails, BookOutline, ManuscriptNode, NewNode, NodeDetails, NodeKind,
    StructureProblem, StructureProblemKind, TrashItem, TrashKind, WritingProgress,
};
use author_core::domain::note::{
    LinkTarget, LinkedItem, LinkedKind, Note, NoteFields, NoteSummary, NoteTrashItem, NoteUrl,
    NoteUrlInput,
};
use author_core::domain::plot::{
    ArcCard, ArcFields, ArcMark, ArcMarkKind, ArcPoint, ArcPointFields, ArcRef, ArcSummary, Board,
    BoardColumn, BoardFields, BoardLane, BoardStarter, BoardSummary, CardFields, CardKind,
    CardPlace, NewBoard, PlanStatus, PlotArc, PlotCard, PlotChange, PlotEntity, PlotScene,
    PlotTarget, PlotThread, PlotTrashItem, PlotTrashKind, ScenePlan, ScenePlanFields, ThreadCard,
    ThreadFields, ThreadKind, ThreadRef, ThreadStatus, ThreadUses,
};
use author_core::domain::project::{ProjectDetails, ProjectSummary};
use author_core::domain::project_search::{
    Appearance, SceneCast, SearchHit, SearchKind, SearchTarget, SnippetPart,
};
use author_core::domain::publication::{
    ChapterBreak, ChapterRange, ChapterStyle, CoverCrop, CoverLabel, CoverPanel, CoverSpec,
    DocxStyle, EditorialElement, EditorialElementKind, EditorialTexts, PageMargins,
    PageNumberStart, PageNumbering, PageSide, PageSizePreset, PdfOutput, PrintBlock, PrintMeasures,
    PrintPage, PrintPreview, PrintRun, PrintSectionKind, PublicationEdition,
    PublicationEditionInput, PublicationFont, PublicationLayout, PublicationOptions,
    PublicationPreview, PublicationSection, PublicationTemplate, ReadingOptions, ReadingPreview,
    ReadingSection, RunningFooter, RunningHeader, TextAlignment, TocEntry,
};
use author_core::domain::relationship::{
    AnchorKind, EntityRelationship, NewRelationship, NewRelationshipType, PointDetails,
    RelatedEntity, RelationshipAnchor, RelationshipDetails, RelationshipDirection,
    RelationshipPoint, RelationshipType, RelationshipTypeLabels,
};
use author_core::domain::relationship_map::{
    MapChapter, MapEdge, MapNode, MapPin, MapQuery, RelationshipGraph, SavedMap, SavedMapSummary,
};
use author_core::domain::search::{
    BookReplace, BookSearch, ReplacedText, SearchQuery, SearchSnippet, TextMatches,
};
use author_core::domain::session::{ChangedText, PreviousSession};
use author_core::domain::settings::{AppearanceSettings, BackupOptions, BackupSettingsView, Theme};
use author_core::domain::sheet::{
    Category, CategoryGroup, ChangeTarget, ChoiceOption, EntityChange, EntitySheet, EntitySummary,
    FieldOptions, FieldType, FieldValue, NewCategory, NewField, OutsideValue, Template,
    TemplateField, TemplateSection, TemplateSummary,
};
use author_core::domain::timeline::{
    CheckSeverity, EventDatesInput, EventDetails, EventParticipant, IgnoredCheck, LaneKind,
    MarkLevel, Period, PeriodInput, RulerMark, Timeline, TimelineCheck, TimelineChecks,
    TimelineEvent, TimelineView, TimelineViewInput, TimelineWarning, WarningKind,
};
use author_core::domain::version::{DocumentVersion, VersionContent, VersionKind};
use ts_rs::{Config, TS};

use crate::commands::ai::AiPreferences;
use crate::commands::app::BootstrapInfo;
use crate::commands::diagnostics::DiagnosticsReport;
use crate::error::CommandError;

const WRITE_SWITCH: &str = "ENREDO_WRITE_BINDINGS";

const HEADER: &str = "\
// Arquivo gerado a partir dos tipos Rust. Não edite à mão.
// Fonte: crates/author-core e src-tauri/src/commands.
// Para regenerar: pnpm bindings:write
";

fn bindings_path() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/shared/api/bindings.ts")
}

fn generate() -> String {
    let config = Config::new();
    let declarations = [
        Theme::decl(&config),
        ProviderKind::decl(&config),
        AiTest::decl(&config),
        AiSettings::decl(&config),
        AiPreferences::decl(&config),
        AppearanceSettings::decl(&config),
        ErrorCode::decl(&config),
        CommandError::decl(&config),
        BootstrapInfo::decl(&config),
        DatabaseDiagnostics::decl(&config),
        DiagnosticsReport::decl(&config),
        ProjectDetails::decl(&config),
        ProjectSummary::decl(&config),
        NodeKind::decl(&config),
        BookDetails::decl(&config),
        Book::decl(&config),
        NodeDetails::decl(&config),
        NewNode::decl(&config),
        ManuscriptNode::decl(&config),
        BookOutline::decl(&config),
        PublicationTemplate::decl(&config),
        PageSizePreset::decl(&config),
        PageMargins::decl(&config),
        PublicationFont::decl(&config),
        TextAlignment::decl(&config),
        ChapterStyle::decl(&config),
        ChapterBreak::decl(&config),
        RunningHeader::decl(&config),
        RunningFooter::decl(&config),
        PageNumberStart::decl(&config),
        PageNumbering::decl(&config),
        PublicationLayout::decl(&config),
        PageSide::decl(&config),
        PrintSectionKind::decl(&config),
        PrintRun::decl(&config),
        PrintBlock::decl(&config),
        PrintPage::decl(&config),
        PrintPreview::decl(&config),
        EditorialElementKind::decl(&config),
        EditorialElement::decl(&config),
        EditorialTexts::decl(&config),
        PublicationEdition::decl(&config),
        PublicationEditionInput::decl(&config),
        ChapterRange::decl(&config),
        CoverCrop::decl(&config),
        CoverLabel::decl(&config),
        CoverPanel::decl(&config),
        PrintMeasures::decl(&config),
        CoverSpec::decl(&config),
        DocxStyle::decl(&config),
        ReadingOptions::decl(&config),
        ReadingSection::decl(&config),
        ReadingPreview::decl(&config),
        PdfOutput::decl(&config),
        PublicationOptions::decl(&config),
        PublicationSection::decl(&config),
        TocEntry::decl(&config),
        PublicationPreview::decl(&config),
        TrashKind::decl(&config),
        TrashItem::decl(&config),
        StructureProblemKind::decl(&config),
        StructureProblem::decl(&config),
        TextDocument::decl(&config),
        DocumentSaved::decl(&config),
        VersionKind::decl(&config),
        DocumentVersion::decl(&config),
        VersionContent::decl(&config),
        ChangedText::decl(&config),
        PreviousSession::decl(&config),
        BackupKind::decl(&config),
        BackupEntry::decl(&config),
        BackupProblem::decl(&config),
        BackupCheck::decl(&config),
        BackupSettingsView::decl(&config),
        BackupOptions::decl(&config),
        WritingProgress::decl(&config),
        CommentKind::decl(&config),
        Comment::decl(&config),
        NewComment::decl(&config),
        SearchQuery::decl(&config),
        SearchSnippet::decl(&config),
        TextMatches::decl(&config),
        BookSearch::decl(&config),
        ReplacedText::decl(&config),
        BookReplace::decl(&config),
        FieldType::decl(&config),
        CategoryGroup::decl(&config),
        Category::decl(&config),
        ChoiceOption::decl(&config),
        FieldOptions::decl(&config),
        TemplateField::decl(&config),
        TemplateSection::decl(&config),
        Template::decl(&config),
        TemplateSummary::decl(&config),
        NewCategory::decl(&config),
        NewField::decl(&config),
        EntitySummary::decl(&config),
        FieldValue::decl(&config),
        OutsideValue::decl(&config),
        EntitySheet::decl(&config),
        ChangeTarget::decl(&config),
        EntityChange::decl(&config),
        RelationshipType::decl(&config),
        NewRelationshipType::decl(&config),
        RelationshipTypeLabels::decl(&config),
        RelationshipDirection::decl(&config),
        RelatedEntity::decl(&config),
        AnchorKind::decl(&config),
        RelationshipAnchor::decl(&config),
        RelationshipPoint::decl(&config),
        EntityRelationship::decl(&config),
        NewRelationship::decl(&config),
        MapQuery::decl(&config),
        MapNode::decl(&config),
        MapEdge::decl(&config),
        MapChapter::decl(&config),
        RelationshipGraph::decl(&config),
        MapPin::decl(&config),
        SavedMapSummary::decl(&config),
        SavedMap::decl(&config),
        RelationshipDetails::decl(&config),
        PointDetails::decl(&config),
        CalendarMonth::decl(&config),
        CalendarEra::decl(&config),
        LeapRule::decl(&config),
        Calendar::decl(&config),
        CalendarDraft::decl(&config),
        DatePrecision::decl(&config),
        DateParts::decl(&config),
        EventParticipant::decl(&config),
        EventDetails::decl(&config),
        EventDatesInput::decl(&config),
        TimelineEvent::decl(&config),
        Period::decl(&config),
        PeriodInput::decl(&config),
        WarningKind::decl(&config),
        TimelineWarning::decl(&config),
        CheckSeverity::decl(&config),
        IgnoredCheck::decl(&config),
        TimelineCheck::decl(&config),
        TimelineChecks::decl(&config),
        MarkLevel::decl(&config),
        RulerMark::decl(&config),
        LaneKind::decl(&config),
        TimelineView::decl(&config),
        TimelineViewInput::decl(&config),
        Timeline::decl(&config),
        AssetGroup::decl(&config),
        AssetSummary::decl(&config),
        AssetFields::decl(&config),
        NoteRef::decl(&config),
        AssetDetails::decl(&config),
        AssetFolder::decl(&config),
        RejectReason::decl(&config),
        RejectedFile::decl(&config),
        ImportReport::decl(&config),
        AssetTrashItem::decl(&config),
        EntityAttachments::decl(&config),
        NoteSummary::decl(&config),
        LinkedKind::decl(&config),
        LinkedItem::decl(&config),
        NoteUrl::decl(&config),
        NoteUrlInput::decl(&config),
        Note::decl(&config),
        NoteFields::decl(&config),
        LinkTarget::decl(&config),
        NoteTrashItem::decl(&config),
        SearchKind::decl(&config),
        SnippetPart::decl(&config),
        SearchTarget::decl(&config),
        SearchHit::decl(&config),
        SourceReason::decl(&config),
        ContextRequest::decl(&config),
        ContextSource::decl(&config),
        ContextReview::decl(&config),
        WritingMode::decl(&config),
        WritingRequest::decl(&config),
        AiConversation::decl(&config),
        CanonStatus::decl(&config),
        CanonLabel::decl(&config),
        CanonFact::decl(&config),
        Evidence::decl(&config),
        Proposal::decl(&config),
        Finding::decl(&config),
        ContinuityIssue::decl(&config),
        EditorialFocus::decl(&config),
        EditorialItem::decl(&config),
        EditorialReport::decl(&config),
        AiTurn::decl(&config),
        SceneCast::decl(&config),
        Appearance::decl(&config),
        ThreadKind::decl(&config),
        ThreadStatus::decl(&config),
        PlanStatus::decl(&config),
        CardKind::decl(&config),
        PlotTarget::decl(&config),
        PlotTrashKind::decl(&config),
        BoardStarter::decl(&config),
        PlotEntity::decl(&config),
        ThreadRef::decl(&config),
        PlotThread::decl(&config),
        ThreadFields::decl(&config),
        ScenePlan::decl(&config),
        ScenePlanFields::decl(&config),
        BoardSummary::decl(&config),
        BoardColumn::decl(&config),
        BoardLane::decl(&config),
        PlotScene::decl(&config),
        PlotCard::decl(&config),
        Board::decl(&config),
        BoardFields::decl(&config),
        NewBoard::decl(&config),
        CardFields::decl(&config),
        CardPlace::decl(&config),
        PlotChange::decl(&config),
        PlotTrashItem::decl(&config),
        ThreadCard::decl(&config),
        ThreadUses::decl(&config),
        ArcMarkKind::decl(&config),
        ArcRef::decl(&config),
        ArcSummary::decl(&config),
        ArcCard::decl(&config),
        ArcPoint::decl(&config),
        PlotArc::decl(&config),
        ArcFields::decl(&config),
        ArcMark::decl(&config),
        ArcPointFields::decl(&config),
    ];

    let mut output = String::from(HEADER);
    for declaration in declarations {
        output.push_str("\nexport ");
        output.push_str(&declaration);
        output.push('\n');
    }
    output
}

#[test]
fn bindings_are_up_to_date() {
    let path = bindings_path();
    let generated = generate();

    if std::env::var_os(WRITE_SWITCH).is_some() {
        std::fs::write(&path, &generated).unwrap();
        return;
    }

    let current = std::fs::read_to_string(&path)
        .unwrap_or_default()
        .replace("\r\n", "\n");
    assert_eq!(
        current, generated,
        "src/shared/api/bindings.ts está desatualizado; rode `pnpm bindings:write`"
    );
}
