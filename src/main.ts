import {HierarchyModal,TraitModal} from "./trait-modal";
import { Plugin } from "obsidian";
import { ArchiveService } from "./archive-service";
import { EditorBridge } from "./editor-bridge";
import { ExcerptBasket } from "./excerpt-basket";
import { KnowledgeLibrary } from "./knowledge";
import { OrderControls } from "./order";
import { Favorites } from "./organize";
import type { FunctionReader } from "./reader";
import { noteScope } from "./reading-state";
import { ReferenceView } from "./reference-view";
import { Sharing } from "./share-modal";
import { flowOrigin } from "./share-selection";
import { SourceStore } from "./source";
import { TransferService } from "./transfer-service";
import { VaultIndex } from "./vault-index";
import { createOutlineWrites } from "./plugin/outline-writes";
import { createOutlineForms } from "./plugin/outline-forms";
import { createArchiveActions } from "./plugin/archive-actions";
import { createReading } from "./plugin/reader-actions";
import { createDefinitions } from "./plugin/definition-actions";
import { createRelations } from "./plugin/relation-actions";
import { createNodeActions } from "./plugin/node-actions";
import { createExternalEditor } from "./plugin/external-editor";
import { registerCommands } from "./plugin/commands";
import { registerEditor } from "./plugin/editor";
import { createWorkspace } from "./plugin/workspace";

export default class CodeOutlinePlugin extends Plugin {
  readonly store = new SourceStore();
  index!: VaultIndex;
  sharing!: Sharing;
  favorites!: Favorites;
  basket!: ExcerptBasket;
  refs!: ReferenceView;
  transfers!: TransferService;
  library!: KnowledgeLibrary;
  orders!: OrderControls;
  archives!: ArchiveService;
  bridge!: EditorBridge;
  reader?: FunctionReader;
  noteRevision = 0;

  // Factories capture the plugin instance. Services and the active reader are
  // resolved when an action runs, after onload has wired the host.
  private readonly workspace = createWorkspace(this);
  private readonly external = createExternalEditor(this);
  private readonly definitions = createDefinitions(this);
  readonly writes = createOutlineWrites(this);
  readonly forms = createOutlineForms(this);
  readonly archive = createArchiveActions(this);
  readonly nodes = createNodeActions(this);
  readonly fields = createRelations(this);
  readonly reading = createReading(this);

  // Keep existing action entry points for host callbacks and integrations.
  readonly compose = this.workspace.compose;
  readonly openBasket = this.workspace.openBasket;
  readonly noteLinks = this.external.noteLinks;
  readonly writeCandidates = this.external.writeCandidates;
  readonly linkDefinition = this.definitions.linkDefinition;
  readonly references = this.definitions.references;
  readonly deep = this.definitions.deep;
  readonly tree = this.writes.tree;
  readonly add = this.forms.add;
  readonly edit = this.forms.edit;
  readonly remove = this.forms.remove;
  readonly archiveOnly = this.archive.archiveOnly;
  readonly order = this.nodes.order;
  readonly relations = this.fields.relations;
  readonly fieldAccess = this.fields.fieldAccess;
  readonly read = this.reading.read;
  readonly overview = this.reading.overview;
  readonly openIndexed = this.reading.openIndexed;
  readonly favorite = this.reading.favorite;

  onload(): void {
    this.index = new VaultIndex(this.app);
    this.sharing = new Sharing(this.app, this.index, this.store, () => this.noteRevision);
    this.favorites = new Favorites(this.app);
    this.basket = new ExcerptBasket(this.app);
    this.refs = new ReferenceView(this.app, this.index, this.store,
      () => this.basket, () => this.noteRevision, (node, view) => this.openIndexed(node, view),
      (path, block, view) => this.sharing.open(flowOrigin(path, block), view),sequence=>this.archiveOnly(undefined,{},undefined,sequence));
    this.transfers = new TransferService(this.app);
    this.library = new KnowledgeLibrary(this.app, this.index, node => this.openIndexed(node),
      this.favorites, this.reading.visitEntry, () => this.compose(),this.store,this.reading.locateOutline,
      node=>new HierarchyModal(this,node).open(),record=>new TraitModal(this,record.path,undefined,record).open());
    this.orders = new OrderControls(this.app, this.order);
    this.archives = new ArchiveService(this.app, this.store, this.index,
      path => this.orders.settings(noteScope(this.app, path)).manual,(path,ids)=>this.orders.remember(path,ids));
    this.bridge = new EditorBridge(this.app, this.index);

    this.workspace.register();
    this.external.register();
    registerEditor(this);
    registerCommands(this);
  }

  onunload(): void {
    this.workspace.closeBasket();
    this.basket?.dispose();
    this.refs?.close();
    this.bridge?.stop();
    this.library?.closeFloating();
    this.reader?.shutdown();
    this.index?.clear();
    this.store.close();
  }
}
