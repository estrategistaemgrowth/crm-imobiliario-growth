import React, { useState } from "react";
import {
  DndContext,
  DragOverlay,
  pointerWithin,
  rectIntersection,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragEndEvent,
  type DragOverEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useDroppable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { GripVertical, ChevronLeft, ChevronRight } from "lucide-react";

export interface KanbanColumnDef {
  key: string;
  label: string;
  color: string;
  dotColor: string;
}

interface KanbanBoardProps<T extends { id: string }> {
  columns: KanbanColumnDef[];
  items: T[];
  getItemStatus: (item: T) => string;
  renderCard: (item: T, isDragging: boolean) => React.ReactNode;
  onMove: (itemId: string, fromStatus: string, toStatus: string) => void;
  onCardClick?: (item: T) => void;
}

function CollapsedColumn({
  column,
  count,
  onExpand,
}: {
  column: KanbanColumnDef;
  count: number;
  onExpand: () => void;
}) {
  return (
    <button
      onClick={onExpand}
      className={cn(
        "flex-shrink-0 w-10 rounded-xl border transition-all hover:w-12 cursor-pointer group",
        column.color
      )}
      title={`Expandir ${column.label}`}
    >
      <div className="flex flex-col items-center py-3 h-full min-h-[300px] sm:min-h-[400px]">
        <div className={cn("w-2.5 h-2.5 rounded-full mb-2", column.dotColor)} />
        <Badge variant="secondary" className="text-xs mb-3">{count}</Badge>
        <span
          className="text-xs font-semibold text-muted-foreground"
          style={{ writingMode: "vertical-lr", textOrientation: "mixed" }}
        >
          {column.label}
        </span>
        <div className="mt-auto">
          <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground transition-colors" />
        </div>
      </div>
    </button>
  );
}

function DroppableColumn({
  column,
  children,
  isOver,
  count,
  itemIds,
  onCollapse,
}: {
  column: KanbanColumnDef;
  children: React.ReactNode;
  isOver: boolean;
  count: number;
  itemIds: string[];
  onCollapse: () => void;
}) {
  const { setNodeRef } = useDroppable({ id: column.key });

  return (
    <div ref={setNodeRef} className="flex-shrink-0 w-[78vw] sm:w-64 snap-center">
      <div
        className={cn(
          "rounded-t-xl border-x border-t p-3 flex items-center justify-between",
          column.color,
          isOver && "ring-2 ring-primary/40"
        )}
      >
        <div className="flex items-center gap-2">
          <div className={cn("w-2.5 h-2.5 rounded-full", column.dotColor)} />
          <span className="font-semibold text-sm">{column.label}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge variant="secondary" className="text-xs">
            {count}
          </Badge>
          <button
            onClick={(e) => { e.stopPropagation(); onCollapse(); }}
            className="p-1 rounded-md hover:bg-background/60 text-muted-foreground hover:text-foreground transition-colors border border-transparent hover:border-border/50"
            title={`Ocultar ${column.label}`}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div
        className={cn(
          "border-x border-b rounded-b-xl min-h-[300px] sm:min-h-[400px] p-2 space-y-2 transition-all",
          column.color,
          isOver && "ring-2 ring-inset ring-primary/20 bg-primary/5"
        )}
      >
        {isOver && (
          <div className="border-2 border-dashed border-primary/40 rounded-lg p-3 text-center text-xs text-primary font-medium flex items-center justify-center gap-1 animate-pulse">
            <GripVertical className="h-3.5 w-3.5" /> Soltar aqui
          </div>
        )}
        <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
          {children}
        </SortableContext>
      </div>
    </div>
  );
}

function DraggableCard<T extends { id: string }>({
  item,
  renderCard,
  onCardClick,
}: {
  item: T;
  renderCard: (item: T, isDragging: boolean) => React.ReactNode;
  onCardClick?: (item: T) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: item.id,
    data: { item },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
    zIndex: isDragging ? 50 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      className="touch-manipulation group flex rounded-xl overflow-hidden border border-border/60 bg-card"
    >
      {/* Drag handle — left strip, part of card flow */}
      <div
        ref={setActivatorNodeRef}
        {...listeners}
        className="flex-shrink-0 w-5 flex items-center justify-center bg-muted/20 hover:bg-muted/40 cursor-grab active:cursor-grabbing transition-colors border-r border-border/50"
        title="Segurar para arrastar"
      >
        <GripVertical className="h-3.5 w-3.5 text-muted-foreground/60" />
      </div>
      {/* Card body — click opens detail */}
      <div
        onClick={(e) => {
          e.stopPropagation();
          if (!isDragging) onCardClick?.(item);
        }}
        className="flex-1 cursor-pointer min-w-0"
      >
        {renderCard(item, isDragging)}
      </div>
    </div>
  );
}

export function KanbanBoard<T extends { id: string }>({
  columns,
  items,
  getItemStatus,
  renderCard,
  onMove,
  onCardClick,
}: KanbanBoardProps<T>) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overColumnKey, setOverColumnKey] = useState<string | null>(null);
  const [collapsedCols, setCollapsedCols] = useState<Set<string>>(new Set());

  const toggleCollapse = (key: string) => {
    setCollapsedCols(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 4 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 10 },
    }),
    useSensor(KeyboardSensor)
  );

  const activeItem = activeId ? items.find((i) => i.id === activeId) : null;

  function handleDragStart(event: DragStartEvent) {
    setActiveId(event.active.id as string);
  }

  function handleDragOver(event: DragOverEvent) {
    const { over } = event;
    if (over) {
      const overId = over.id as string;
      const isColumn = columns.some((c) => c.key === overId);
      if (isColumn) {
        // Auto-expand collapsed column when dragging over it
        if (collapsedCols.has(overId)) {
          setCollapsedCols(prev => { const next = new Set(prev); next.delete(overId); return next; });
        }
        setOverColumnKey(overId);
      } else {
        const overItem = items.find((i) => i.id === overId);
        if (overItem) {
          setOverColumnKey(getItemStatus(overItem));
        }
      }
    } else {
      setOverColumnKey(null);
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveId(null);
    setOverColumnKey(null);

    if (!over || !active) return;

    const draggedItem = items.find((i) => i.id === active.id);
    if (!draggedItem) return;

    const fromStatus = getItemStatus(draggedItem);
    let toStatus: string;

    const overId = over.id as string;
    const isColumn = columns.some((c) => c.key === overId);
    if (isColumn) {
      toStatus = overId;
    } else {
      const overItem = items.find((i) => i.id === overId);
      if (!overItem) return;
      toStatus = getItemStatus(overItem);
    }

    if (fromStatus !== toStatus) {
      onMove(draggedItem.id, fromStatus, toStatus);
    }
  }

  function handleDragCancel() {
    setActiveId(null);
    setOverColumnKey(null);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={(args) => {
        // Try pointerWithin first, fall back to rectIntersection for better drop detection
        const pointerCollisions = pointerWithin(args);
        if (pointerCollisions.length > 0) return pointerCollisions;
        return rectIntersection(args);
      }}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div className="flex gap-4 overflow-x-auto pb-6 select-none snap-x snap-mandatory sm:snap-none scroll-smooth max-h-[calc(100vh-220px)]">
        {columns.map((col) => {
          const colItems = items.filter((i) => getItemStatus(i) === col.key);
          const colItemIds = colItems.map((i) => i.id);
          const isCollapsed = collapsedCols.has(col.key);

          if (isCollapsed) {
            return (
              <CollapsedColumn
                key={col.key}
                column={col}
                count={colItems.length}
                onExpand={() => toggleCollapse(col.key)}
              />
            );
          }

          return (
            <DroppableColumn
              key={col.key}
              column={col}
              isOver={overColumnKey === col.key}
              count={colItems.length}
              itemIds={colItemIds}
              onCollapse={() => toggleCollapse(col.key)}
            >
              {colItems.map((item) => (
                <DraggableCard
                  key={item.id}
                  item={item}
                  renderCard={renderCard}
                  onCardClick={onCardClick}
                />
              ))}
            </DroppableColumn>
          );
        })}
      </div>

      <DragOverlay dropAnimation={{ duration: 200, easing: "ease" }}>
        {activeItem ? (
          <div className="opacity-90 shadow-2xl scale-[1.02] rotate-1 pointer-events-none">
            {renderCard(activeItem, true)}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
